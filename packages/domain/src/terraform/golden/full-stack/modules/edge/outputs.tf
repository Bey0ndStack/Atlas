output "security_group_ids" {
  description = "Security group ids by Atlas resource id."

  value = {
    alb_sg = aws_security_group.alb_sg.id
    app_sg = aws_security_group.app_sg.id
    db_sg  = aws_security_group.db_sg.id
  }
}

output "alb_arns" {
  description = "Application load balancer ARNs by Atlas resource id."

  value = {
    web_alb = aws_lb.web_alb.arn
  }
}

output "alb_dns_names" {
  description = "Application load balancer DNS names by Atlas resource id."

  value = {
    web_alb = aws_lb.web_alb.dns_name
  }
}

output "target_group_arns" {
  description = "Target group ARNs by the Atlas relationship id of the routes_to that created them."

  value = {
    alb_to_service = aws_lb_target_group.alb_to_service.arn
  }
}
