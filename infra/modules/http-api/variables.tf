variable "name" {
  type = string
}

variable "lambda_function_name" {
  type = string
}

variable "lambda_invoke_arn" {
  type = string
}

# One cold app launch is about 17 requests at once, so the burst takes three launches together. At 100, too many
# cold instances read SSM at once and it refused some (#1411). The rate stays low because it caps what a sustained
# flood can cost.
variable "throttling_burst_limit" {
  type    = number
  default = 60
}

variable "throttling_rate_limit" {
  type    = number
  default = 10
}
