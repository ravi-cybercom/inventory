import { expect, test } from 'vitest'
import { demoClient } from '../demo/client'
// Pictures and files in the test shop go through the same rules as in Supabase.
test.runIf(process.env.DEMO)('the test shop keeps pictures and files', async () => {
  const c: any = demoClient(), png = (n: string) => new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), x => x.charCodeAt(0))], n, { type: 'image/png' })
  expect((await c.auth.signInWithPassword({ email: 'cashier@example.com', password: 'demo1234' })).error).toBeNull(); const uid = (await c.auth.getSession()).data.session.user.id
  // their own photo is kept, someone else's folder is refused
  expect((await c.storage.from('avatars').upload(`${uid}/a`, png('me.png'))).error).toBeNull(); const url = c.storage.from('avatars').getPublicUrl(`${uid}/a`).data.publicUrl; expect(url).toMatch(/^data:image\//)
  expect((await c.rpc('set_my_picture', { p_url: url })).error).toBeNull(); expect((await c.rpc('my_access')).data.avatar_url).toBe(url)
  expect((await c.storage.from('avatars').upload('someone-else/a', png('me.png'))).error).toBeTruthy(); expect((await c.storage.from('receipts').upload('r1', png('bill.png'))).error).toBeTruthy()
  // a team file, and what the shop owner may add
  expect((await c.storage.from('team-files').upload('f1', new File(['hello'], 'list.txt', { type: 'text/plain' }))).error).toBeNull(); expect((await c.storage.from('team-files').createSignedUrl('f1')).data.signedUrl).toMatch(/^blob:/)
  await c.auth.signInWithPassword({ email: 'admin@example.com', password: 'demo1234' }); for (const [b, p] of [['product-images', 'p1.png'], ['receipts', 'r1']]) expect((await c.storage.from(b).upload(p, png(p))).error).toBeNull()
  expect((await c.storage.from('product-images').remove(['p1.png'])).error).toBeNull()
}, 60000)
