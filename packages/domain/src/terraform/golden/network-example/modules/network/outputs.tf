output "vpc_ids" {
  description = "VPC ids by Atlas resource id."

  value = {
    main_vpc = aws_vpc.main_vpc.id
  }
}

output "subnet_ids" {
  description = "Subnet ids by Atlas resource id."

  value = {
    private_a = aws_subnet.private_a.id
    private_b = aws_subnet.private_b.id
    public_a  = aws_subnet.public_a.id
    public_b  = aws_subnet.public_b.id
  }
}

output "route_table_ids" {
  description = "Route table ids by Atlas resource id."

  value = {
    private_rt_a = aws_route_table.private_rt_a.id
    private_rt_b = aws_route_table.private_rt_b.id
    public_rt    = aws_route_table.public_rt.id
  }
}
