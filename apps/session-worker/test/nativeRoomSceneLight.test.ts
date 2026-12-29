import fs from 'node:fs'
const f = process.argv[2]
const lines = fs.readFileSync(f, 'utf8').split('\n').reverse()
for (const l of lines) {
  if (!l.includes('sandInTheEyes')) continue
  let j
  try {
    j = JSON.parse(l)
  } catch {
    continue
  }
  for (const c of j.message?.content ?? []) {
    const cmd = c?.input?.command
    if (
      cmd?.includes('| Set-Content apps/session-worker/test/nativeRoomSceneLight.test.ts') &&
      cmd.startsWith("@'")
    ) {
      let t = cmd.slice(3, cmd.indexOf("\n'@ | Set-Content"))
      t = t
        .replace("api/liveSessions'", "api/liveSessions'")
        .replace(
          /creature: plainWolf,\s+label: '(\w+)'/g,
          "creature: { ...plainWolf, label: '$1' }"
        )
      fs.writeFileSync('apps/session-worker/test/nativeRoomSceneLight.test.ts', t + '\n')
      console.log(t.length)
      process.exit()
    }
  }
}
