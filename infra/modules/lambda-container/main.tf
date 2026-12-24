terraform {
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

data "aws_region" "current" {}
data "aws_caller_identity" "current" {}

locals {
  ssm_arn_prefix = "arn:aws:ssm:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:parameter${var.ssm_path_prefix}"
}

resource "aws_ecr_repository" "this" {
  name                 = var.name
  image_tag_mutability = "IMMUTABLE"
  force_delete         = false

  image_scanning_configuration {
    scan_on_push = false
  }
}

resource "aws_ecr_lifecycle_policy" "this" {
  repository = aws_ecr_repository.this.name

  policy = jsonencode({
    rules = [
      {
        rulePriority = 1
        description  = "Expire untagged images after one day"
        selection = {
          tagStatus   = "untagged"
          countType   = "sinceImagePushed"
          countUnit   = "days"
          countNumber = 1
        }
        action = { type = "expire" }
      },
      {
        rulePriority = 2
        description  = "Keep the last ${var.keep_images} images"
        selection = {
          tagStatus   = "any"
          countType   = "imageCountMoreThan"
          countNumber = var.keep_images
        }
        action = { type = "expire" }
      },
    ]
  })
}

resource "aws_cloudwatch_log_group" "this" {
  name              = "/aws/lambda/${var.name}"
  retention_in_days = var.log_retention_days
}

data "aws_iam_policy_document" "assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "this" {
  name               = var.name
  assume_role_policy = data.aws_iam_policy_document.assume.json
}

data "aws_iam_policy_document" "runtime" {
  statement {
    sid       = "WriteLogs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.this.arn}:*"]
  }

  # Only the parameters under this function's own prefix.
  # The code reads them all with GetParameters. GetParameter stays for the
  # older image, which runs while a deploy applies and after a rollback.
  statement {
    sid       = "ReadOwnSecrets"
    actions   = ["ssm:GetParameter", "ssm:GetParameters"]
    resources = ["${local.ssm_arn_prefix}/*"]
  }

  # Absent unless the caller lists functions, so an environment that does not
  # use it keeps an unchanged policy.
  dynamic "statement" {
    for_each = length(var.invoke_function_arns) == 0 ? [] : [1]

    content {
      sid       = "InvokeFunctions"
      actions   = ["lambda:InvokeFunction"]
      resources = var.invoke_function_arns
    }
  }

  # Resident photos (docs/adr/0012). Absent unless the caller passes the bucket.
  # s3:ListBucket on the bucket itself, so a HEAD on a missing key answers 404,
  # not 403, and the API can tell "missing" from "forbidden".
  dynamic "statement" {
    for_each = var.photos_bucket_arn == "" ? [] : [1]

    content {
      sid       = "PhotosList"
      actions   = ["s3:ListBucket"]
      resources = [var.photos_bucket_arn]
    }
  }

  dynamic "statement" {
    for_each = var.photos_bucket_arn == "" ? [] : [1]

    content {
      sid       = "PhotosPending"
      actions   = ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"]
      resources = ["${var.photos_bucket_arn}/pending/*"]
    }
  }

  dynamic "statement" {
    for_each = var.photos_bucket_arn == "" ? [] : [1]

    content {
      sid       = "PhotosAvatars"
      actions   = ["s3:PutObject", "s3:DeleteObject"]
      resources = ["${var.photos_bucket_arn}/avatars/*"]
    }
  }
}

resource "aws_iam_role_policy" "runtime" {
  name   = "runtime"
  role   = aws_iam_role.this.id
  policy = data.aws_iam_policy_document.runtime.json
}

# No reserved or provisioned concurrency: new accounts have a low quota and a
# reservation can fail the apply. Throttle at the gateway instead.
resource "aws_lambda_function" "this" {
  function_name = var.name
  role          = aws_iam_role.this.arn
  package_type  = "Image"
  image_uri     = "${aws_ecr_repository.this.repository_url}:${var.image_tag}"
  architectures = ["x86_64"]
  memory_size   = var.memory_size
  timeout       = var.timeout

  environment {
    variables = var.environment
  }

  depends_on = [
    aws_cloudwatch_log_group.this,
    aws_iam_role_policy.runtime,
  ]
}
