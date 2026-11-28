# Cloudflare edge configuration

This directory holds the WAF and traffic-rule plan in [`RULES.md`](RULES.md).
It no longer contains a Worker.

Chain-aware account/post metadata, blog-host HTML/RSS/sitemap/robots and CSP
reports are served by the origin metadata service in
[`../origin/`](../origin/), proxied by nginx. Apex and blog vhosts live in
[`../nginx/`](../nginx/).
