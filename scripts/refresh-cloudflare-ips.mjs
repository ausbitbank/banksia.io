#!/usr/bin/env node
// Keep deploy/nginx/cloudflare-realip.conf in sync with Cloudflare's published
// edge ranges. Stale ranges mean either lost visitor IPs or, worse, trusting a
// forwarding header from an address Cloudflare no longer owns.

import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const SOURCES = [
  ['IPv4', 'https://www.cloudflare.com/ips-v4'],
  ['IPv6', 'https://www.cloudflare.com/ips-v6']
]
const target = resolve(process.cwd(), 'deploy/nginx/cloudflare-realip.conf')
const clientIpTarget = resolve(process.cwd(), 'deploy/nginx/cloudflare-client-ip.conf')

const fetchRanges = async (family, url) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url} -> ${res.status}`)
  const ranges = (await res.text())
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)

  if (!ranges.length) throw new Error(`${url} returned no ranges`)
  for (const range of ranges) {
    if (!/^[0-9a-f:.]+\/\d+$/i.test(range)) throw new Error(`Unexpected ${family} range: ${range}`)
  }
  return ranges
}

const [ipv4, ipv6] = await Promise.all(SOURCES.map(([family, url]) => fetchRanges(family, url)))
const block = (family, ranges) => `# ${family}\n` + ranges.map(range => `set_real_ip_from ${range};`).join('\n')

const conf = `# Cloudflare edge ranges.
#
# Trust CF-Connecting-IP only when the connection itself comes from one of
# these addresses, so a client hitting the origin directly cannot spoof its
# IP. Included by deploy/nginx/banksia.io.conf.
#
# Source: https://www.cloudflare.com/ips-v4 and /ips-v6
# Regenerate with: node scripts/refresh-cloudflare-ips.mjs
# Generated: ${new Date().toISOString().slice(0, 10)}

${block('IPv4', ipv4)}

${block('IPv6', ipv6)}

real_ip_header proxy_protocol;
real_ip_recursive on;
`

// HAProxy forwards the TCP peer in the PROXY header. When that peer is a
// Cloudflare edge address, the end-user address is CF-Connecting-IP; for a
// direct client, the PROXY address is already the client. This map restores
// the true client IP without trusting 127.0.0.1 or a client-supplied header.
const clientIpConfig = `# Cloudflare client-IP map.
#
# Source: https://www.cloudflare.com/ips-v4 and /ips-v6
# Regenerate with: node scripts/refresh-cloudflare-ips.mjs
# Generated: ${new Date().toISOString().slice(0, 10)}
#
# Included at http scope before the vhosts. $proxy_protocol_addr is set by the
# nginx PROXY-protocol listener; $banksia_client_ip is the address to use for
# access logs, rate-limit keys and X-Real-IP.

geo $proxy_protocol_addr $banksia_from_cloudflare {
    default 0;
${[...ipv4, ...ipv6].map(range => '    ' + range + ' 1;').join('\n')}
}

map $banksia_from_cloudflare $banksia_client_ip {
    1       $http_cf_connecting_ip;
    default $proxy_protocol_addr;
}
`

await writeFile(target, conf, 'utf8')
await writeFile(clientIpTarget, clientIpConfig, 'utf8')
console.log(`Wrote ${ipv4.length} IPv4 and ${ipv6.length} IPv6 ranges to deploy/nginx/cloudflare-realip.conf and cloudflare-client-ip.conf.`)
console.log('Copy it to /etc/nginx/cloudflare-realip.conf and run `nginx -t && systemctl reload nginx`.')
