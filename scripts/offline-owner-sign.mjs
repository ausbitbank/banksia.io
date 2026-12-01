#!/usr/bin/env node
// Offline owner signer for Banksia recovery packets.
//
// This script is intentionally dependency-light and never touches the network.
// It reads a public Banksia signing packet, asks for the owner WIF locally,
// signs the packet digest and writes the signed transaction for the user to
// carry back to the online machine.
//
// Run it on a machine that holds the owner key and that you trust:
//   node scripts/offline-owner-sign.mjs signing-packet.json signed-transaction.json
//
// The WIF is read without echo and is never written to a file, a log or the
// environment unless you deliberately set BANKSIA_OWNER_WIF yourself.

import { readFile, writeFile } from 'node:fs/promises'
import { PrivateKey, Signature } from 'hive-tx'

const PACKET_KIND = 'banksia-owner-signing-request'
const SIGNATURE_RE = /^[0-9a-f]{130}$/

function usage () {
  console.error('Usage: node scripts/offline-owner-sign.mjs <signing-packet.json> [signed-transaction.json]')
  console.error('')
  console.error('The packet is produced by the Banksia recovery page. This script never uses the network.')
}

function promptHidden (label) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin
    const stdout = process.stdout
    if (!stdin.isTTY) {
      reject(new Error('No interactive terminal. Set BANKSIA_OWNER_WIF to sign non-interactively.'))
      return
    }
    stdout.write(label)
    stdin.resume()
    stdin.setRawMode(true)
    stdin.setEncoding('utf8')
    let value = ''
    const finish = (error) => {
      stdin.removeListener('data', onData)
      stdin.setRawMode(false)
      stdin.pause()
      stdout.write('\n')
      if (error) reject(error)
      else resolve(value)
    }
    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === '\u0003') return finish(new Error('Cancelled.'))
        if (char === '\r' || char === '\n') return finish()
        if (char === '\u0004') return finish()
        if (char === '\u007f' || char === '\b') {
          value = value.slice(0, -1)
          continue
        }
        value += char
      }
    }
    stdin.on('data', onData)
  })
}

function parsePacket (value) {
  if (!value || typeof value !== 'object') throw new Error('The signing packet is not valid JSON.')
  if (value.kind === 'banksia-signed-owner-transaction') {
    throw new Error('That file is already a signed transaction. Paste it into Banksia instead of signing it again.')
  }
  if (value.kind !== PACKET_KIND) {
    if (value.operation && value.mode) {
      throw new Error('That is an owner operation JSON, not an offline signing packet. In Banksia open Recover → Change owner keys → 2 Sign & broadcast, press Prepare offline packet, then download the signing packet. The operation JSON is for an owner-capable wallet, not this script.')
    }
    throw new Error('That file is not a Banksia owner signing packet. Create one with Prepare offline packet in the recovery console.')
  }
  if (!/^[0-9a-f]{64}$/i.test(String(value.digest || ''))) throw new Error('The signing packet has no valid digest.')
  if (!value.transaction || !Array.isArray(value.transaction.operations) || !value.transaction.operations.length) {
    throw new Error('The signing packet has no transaction.')
  }
  return value
}

function signDigest (packet, wif) {
  const key = PrivateKey.from(String(wif || '').trim())
  const signature = key.sign(Buffer.from(packet.digest, 'hex')).customToString()
  if (!SIGNATURE_RE.test(signature)) throw new Error('The signer produced an unexpected signature.')
  const publicKey = Signature.from(signature).getPublicKey(packet.digest).toString()
  const expected = Array.isArray(packet.authorityKeys) ? packet.authorityKeys : []
  if (expected.length && !expected.includes(publicKey)) {
    throw new Error('This key (' + publicKey + ') is not in the prepared ' + packet.authority + ' authority.')
  }
  return { signature, publicKey }
}

async function main () {
  const [, , packetPath, outputPath] = process.argv
  if (!packetPath || packetPath === '--help' || packetPath === '-h') {
    usage()
    process.exit(packetPath ? 0 : 1)
  }

  const packet = parsePacket(JSON.parse(await readFile(packetPath, 'utf8')))
  console.error('Banksia owner signing request')
  console.error('  account:   @' + packet.account)
  console.error('  authority: ' + packet.authority)
  console.error('  expires:   ' + packet.transaction.expiration + ' (chain UTC)')
  console.error('  digest:    ' + packet.digest)
  console.error('  operation: ' + packet.transaction.operations[0][0])
  console.error('')

  let wif = process.env.BANKSIA_OWNER_WIF || ''
  if (!wif) {
    wif = await promptHidden('Owner WIF (hidden, never stored): ')
  } else {
    console.error('Using BANKSIA_OWNER_WIF from the environment.')
  }

  const signed = signDigest(packet, wif)

  const transaction = {
    ...packet.transaction,
    signatures: [signed.signature]
  }
  const output = outputPath || packetPath.replace(/\.json$/i, '') + '-signed.json'
  await writeFile(output, JSON.stringify({
    kind: 'banksia-signed-owner-transaction',
    account: packet.account,
    digest: packet.digest,
    signer: signed.publicKey,
    transaction
  }, null, 2) + '\n', { mode: 0o600 })

  console.error('')
  console.error('Signed with ' + signed.publicKey + '.')
  console.error('Wrote ' + output + '.')
  console.error('Move that file to the online machine and paste it into Banksia. Verify the signer key before broadcasting.')
}

main().catch(error => {
  console.error('Offline signing failed: ' + (error?.message || error))
  process.exit(1)
})
