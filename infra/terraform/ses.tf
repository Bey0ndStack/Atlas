resource "aws_sesv2_email_identity" "this" {
  count          = var.ses_identity == "" ? 0 : 1
  email_identity = var.ses_identity
}
