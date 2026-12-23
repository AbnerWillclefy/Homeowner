variable "name" {
  type = string
}

variable "lambda_function_name" {
  type = string
}

variable "lambda_invoke_arn" {
  type = string
}

# One cold app launch is about 17 requests at once, so the burst takes five launches together. The rate stays
# low because it caps what a sustained flood can cost.
variable "throttling_burst_limit" {
  type    = number
  default = 100
}

variable "throttling_rate_limit" {
  type    = number
  default = 10
}
