#!/usr/bin/env bash
# Read-only inventory of the VPS before deploying (RAM, CPU, disk, ports, existing containers/services). Changes nothing.
set -u
echo "== resources"; free -h; nproc; df -h /; uptime
echo "== docker"; docker ps --format '{{.Names}}\t{{.Image}}\t{{.Ports}}' 2>/dev/null
echo "== pm2"; pm2 ls 2>/dev/null || true
echo "== listening ports"; ss -ltnp 2>/dev/null | awk 'NR>1{print $4, $6}'
echo "== nginx"; nginx -t 2>&1 | tail -2; ls /etc/nginx/sites-enabled 2>/dev/null
echo "== mongo/corgi"; docker stats --no-stream --format '{{.Name}} {{.MemUsage}} {{.CPUPerc}}' 2>/dev/null
