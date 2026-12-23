import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ChevronRight, Lock, RotateCcw } from 'lucide-react'
import { rpc, useAction, useAll, useRpc, type Row } from '../lib/api'
import { useAuth } from '../lib/auth'
import { MENUS, missing, permName, type MenuLeaf } from '../lib/menus'
import { t } from '../lib/i18n'
import { Button, Card, Empty, ErrorBox, Page, SearchBox, Select, Spinner, Tabs, Thumb, cx, useSay } from '../components/ui'

const ITEMS = MENUS.map(g => ({ ...g, items: g.items.map(i => ({ ...i, leaves: i.leaves.filter(l => !l.fixed) })).filter(i => i.leaves.length) }))
const ALL = ITEMS.flatMap(g => g.items.flatMap(i => i.leaves))
const same = (a: string[], b: string[]) => a.length === b.length && a.every(x => b.includes(x))
const count = (perms: string[], hidden: string[]) => ALL.filter(l => !hidden.includes(l.to) && missing(perms, l)?.length === 0).length

/** One box for several menus: ticked, empty, or a line when only some are on */
function Tick({ on, some, label, disabled, onChange }: { on: boolean; some?: boolean; label: string; disabled?: boolean; onChange: (on: boolean) => void }) {
  const box = useRef<HTMLInputElement>(null); useEffect(() => { if (box.current) box.current.indeterminate = !!some && !on }, [some, on])
  return <input ref={box} type="checkbox" className="size-4.5 shrink-0" aria-label={label} checked={on} disabled={disabled} onChange={e => onChange(e.target.checked)} />
}

/** The menus of one role, or of one person on top of their role */
function Editor({ role, person, others, onDirty, keep }: { keep: (send: () => Promise<unknown>) => Promise<void>; role: Row; person?: Row; others: Row[]; onDirty: (on: boolean) => void }) {
  const say = useSay(), { settings } = useAuth(), base: string[] = role.hidden_menus
  const now = person ? [...base, ...person.hidden].filter((x: string) => !person.shown.includes(x)) : base
  const [off, setOff] = useState<string[]>(now), [grant, setGrant] = useState<string[]>([]), [q, setQ] = useState('')
  const perms = useMemo(() => [...role.permissions, ...grant] as string[], [role.permissions, grant]), needs = (l: MenuLeaf, p = perms) => missing(p, l)
  const isOn = (l: MenuLeaf, p = perms, o = off) => !o.includes(l.to) && needs(l, p)?.length === 0
  // A role can be given what a menu needs. A person cannot: that would change what their role means.
  const fixed = (l: MenuLeaf) => { const n = needs(l); return n === null || (!!person && n.length > 0) }
  const turn = (leaves: MenuLeaf[], on: boolean) => {
    const mine = leaves.filter(l => !fixed(l)), to = mine.map(l => l.to); if (!on) return setOff([...new Set([...off, ...to])])
    const more = [...new Set(mine.flatMap(l => needs(l) ?? []))], after = [...perms, ...more]
    // What else the new permission would open stays off until someone ticks it
    const beside = more.length ? ALL.filter(l => !to.includes(l.to) && needs(l)?.length !== 0 && needs(l, after)?.length === 0).map(l => l.to) : []
    setGrant([...grant, ...more]); setOff([...new Set([...off, ...beside])].filter(x => !to.includes(x)))
  }
  // Only the permissions that a ticked menu really needs are given
  const giving = grant.reduceRight((keep, g) => { const less = keep.filter(x => x !== g); return ALL.every(l => isOn(l) === isOn(l, [...role.permissions, ...less])) ? less : keep }, grant)
  const dirty = !same(off, now) || giving.length > 0; useEffect(() => { onDirty(dirty); return () => onDirty(false) }, [dirty, onDirty])
  const go = useAction(async () => {
    if (person) return keep(() => rpc('set_user_menus', { p_user: person.id, p_hidden: off.filter(x => !base.includes(x)), p_shown: base.filter(x => !off.includes(x)) }))
    return keep(() => rpc('set_role_menus', { p_role: role.id, p_hidden: off, p_grant: giving }))
  }, { done: () => { setGrant([]); say.ok('Menus saved. People who are signed in see it within a minute.') }, failed: say.bad })
  const save = async () => { if (giving.length && !await say.ask({ title: `Give ${role.name} more access?`, text: <>These menus only work when the role may also look at or use: <b className="text-ink font-medium">{giving.map(p => t(permName(p))).join(', ')}</b>. Everyone with this role gets it.</>, yes: 'Give access and save' })) return; go.mutate() }
  const s = q.trim().toLowerCase(), hit = (l: MenuLeaf, g: string) => !s || [t(l.label), l.under ? t(l.under) : '', t(g)].some(x => x.toLowerCase().includes(s))
  const groups = ITEMS.map(g => ({ ...g, items: g.items.map(i => ({ ...i, leaves: i.leaves.filter(l => hit(l, g.label)) })).filter(i => i.leaves.length) })).filter(g => g.items.length)
  const many = (leaves: MenuLeaf[]) => { const can = leaves.filter(l => !fixed(l)), on = can.filter(l => isOn(l)).length; return { on: can.length > 0 && on === can.length, some: on > 0, disabled: !can.length, n: on } }
  const line = (l: MenuLeaf, icon?: any) => {
    const n = needs(l), on = isOn(l), stuck = fixed(l), I = icon, own = person && !stuck && off.includes(l.to) !== base.includes(l.to)
    return <label key={l.to} className={cx('flex items-center gap-2.5 rounded-lg px-2 py-1.5', stuck ? 'text-dim' : 'cursor-pointer hover:bg-soft')}><Tick on={on} label={l.under ? `${t(l.under)}: ${t(l.label)}` : t(l.label)} disabled={stuck} onChange={x => turn([l], x)} />{I && <I size={17} className="text-dim shrink-0" />}<span className="min-w-0 flex-1">{t(l.label)}</span>
      {own && <span className="rounded-md bg-brand-soft text-brand px-1.5 py-0.5 text-[11px] font-medium">{t(on ? 'Added' : 'Taken away')}</span>}{n === null ? <span className="text-[11px]">{t('Admins only')}</span> : n.length > 0 && <Lock size={13} role="img" aria-label={t(person ? 'Their role does not allow this' : 'Needs more access')} className="shrink-0" />}</label>
  }
  return <div className="space-y-4 min-w-0">
    <Card><div className="flex flex-wrap items-center gap-x-4 gap-y-3"><div className="me-auto min-w-0"><h2 className="text-lg font-semibold truncate">{person ? person.name : role.name}</h2><p className="text-dim">{person ? <>{t('Role')}: {role.name}. {t('Changes here are for this person only.')}</> : t('Everyone with this role gets these menus.')}</p></div>
      <p className="tabular-nums"><b className="text-xl font-semibold">{ALL.filter(l => isOn(l)).length}</b> <span className="text-dim">{t('menus on')}</span></p></div>
      <div className="flex flex-wrap items-center gap-2 mt-4"><SearchBox value={q} onChange={setQ} placeholder="Find a menu" /><Button onClick={() => turn(ALL.filter(l => needs(l)?.length === 0), true)}>Show all</Button><Button onClick={() => turn(ALL, false)}>Hide all</Button>
        {person ? <Button disabled={same(off, base)} onClick={() => setOff(base)}><RotateCcw size={15} />Same as the role</Button> : <Select className="w-52!" label="Copy from another role" value="" empty="Copy from another role" options={others.map(r => ({ value: r.id, label: r.name }))} onChange={id => { const r = others.find(x => x.id === id); if (r) { setGrant([]); setOff(r.hidden_menus) } }} />}</div>
      <p className="mt-3 text-xs text-dim flex gap-1.5"><Lock size={13} className="shrink-0 mt-0.5" />{t(person ? 'Menus with a lock need more than this role allows. Change the role to open them.' : 'Menus with a lock need more access. Tick one and the role gets that access when you save.')}</p></Card>
    {!groups.length && <Card><Empty>No menu matches.</Empty></Card>}
    <div className="gap-4 md:columns-2 2xl:columns-3">{groups.map(g => { const leaves = g.items.flatMap(i => i.leaves), m = many(leaves), idle = g.mod && settings.modules?.[g.mod] === false
      return <section key={g.label} aria-label={t(g.label)} className="card mb-4 break-inside-avoid"><header className="flex items-center gap-2.5 px-4 py-3 border-b border-line"><Tick {...m} label={`${t(g.label)}: ${t('all')}`} onChange={x => turn(leaves, x)} /><h3 className="font-semibold me-auto">{t(g.label)}</h3>{idle && <span className="rounded-md bg-warn-soft text-warn px-1.5 py-0.5 text-[11px] font-medium">{t('Off in Settings')}</span>}<span className="text-xs text-dim tabular-nums">{m.n} / {leaves.length}</span></header>
        <div className="p-2">{g.items.map(i => i.leaves.length === 1 && !i.leaves[0].under ? line(i.leaves[0], i.icon) : <div key={i.label} className="py-0.5"><div className="flex items-center gap-2.5 px-2 py-1.5"><Tick {...many(i.leaves)} label={`${t(g.label)}, ${t(i.label)}: ${t('all')}`} onChange={x => turn(i.leaves, x)} /><i.icon size={17} className="text-dim shrink-0" /><span className="font-medium">{t(i.label)}</span></div><div className="ms-4.5 ps-3 border-s border-line">{i.leaves.map(l => line(l))}</div></div>)}</div></section> })}</div>
    {dirty && <div className="sticky bottom-3 z-10 card shadow-xl flex flex-wrap items-center gap-2 p-3"><p className="me-auto px-1">{t('You have changes that are not saved.')}</p><Button onClick={() => { setOff(now); setGrant([]) }}>Undo</Button><Button kind="main" busy={go.isPending} onClick={() => void save()}>Save menus</Button></div>}
  </div>
}

/** Where the super admin chooses which menus every role and every person gets */
export default function Menus() {
  const [params, set] = useSearchParams(), say = useSay(), [dirty, setDirty] = useState(false), roles = useAll('v_roles', { order: 'created_at' }), people = useRpc<Row[]>('menu_people')
  const by = params.has('user') ? 'user' : 'role', list = (roles.data ?? []).filter(r => !r.is_super), team = people.data ?? [], id = params.get(by)
  const person = by === 'user' ? team.find(p => p.id === id) ?? team[0] : undefined, role = by === 'user' ? list.find(r => r.id === person?.role_id) : list.find(r => r.id === id) ?? list[0]
  const open = async (k: string, v: string) => { if (dirty && !await say.ask({ title: 'Leave without saving?', text: 'Your menu changes are not saved yet.', yes: 'Leave', danger: true })) return; set({ [k]: v }, { replace: true }) }
  const rows = by === 'user' ? team.map(p => { const r = list.find(x => x.id === p.role_id), n = p.hidden.length + p.shown.length; return { id: p.id, name: p.name, sub: r?.name ?? '', note: n ? `${n} ${t('own')}` : '', pic: p.avatar_url as string | undefined, face: true } }) : list.map(r => ({ id: r.id, name: r.name, sub: `${r.users} ${t(r.users === 1 ? 'person' : 'people')}`, note: `${count(r.permissions, r.hidden_menus)}`, pic: undefined, face: false })), cur = by === 'user' ? person?.id : role?.id
  // Right after saving, the lists are still on their way: ticking boxes on the old ones would undo the wrong thing
  const tag = `${by}${cur}`, fresh = useRef(''), saves = useRef(0); if (!saves.current && !roles.isFetching && !people.isFetching) fresh.current = tag
  const [, done] = useState(0), keep = async (send: () => Promise<unknown>) => { saves.current++; try { await send(); await Promise.all([roles.refetch(), people.refetch()]) } finally { saves.current--; done(x => x + 1) } }
  return <Page title="Menu access" sub="Choose which menus each role and each person can open. You always see everything."><Tabs value={by} onChange={k => void open(k, '')} tabs={[['role', 'By role'], ['user', 'By person']]} />
    <div className="mt-4">{roles.error || people.error ? <ErrorBox error={roles.error ?? people.error} /> : roles.isPending || people.isPending ? <Spinner /> : !rows.length || !role ? <Card><Empty>{by === 'user' ? 'Nobody else is active yet. Add people under Users.' : 'There is no other role yet.'}</Empty></Card> : <div className="grid gap-4 lg:grid-cols-[250px_1fr] items-start">
      <div className="lg:hidden"><Select label={by === 'user' ? 'Person' : 'Role'} value={cur} onChange={v => void open(by, v)} options={rows.map(r => ({ value: r.id, label: r.face ? `${r.name} (${r.sub})` : r.name }))} /></div>
      <nav aria-label={t(by === 'user' ? 'People' : 'Roles')} className="card p-2 max-lg:hidden sticky top-24 max-h-[calc(100dvh-8rem)] overflow-y-auto">{rows.map(r => <button key={r.id} aria-current={r.id === cur || undefined} onClick={() => r.id !== cur && void open(by, r.id)} className={cx('w-full flex items-center gap-3 rounded-lg px-3 py-2 text-start', r.id === cur ? 'bg-brand-soft text-brand' : 'hover:bg-soft')}>{r.face && <Thumb round src={r.pic} name={r.name} size={32} />}<span className="min-w-0 flex-1"><span className="block font-medium truncate">{r.name}</span><span className="block text-xs text-dim truncate">{r.sub}</span></span>{r.note && <span className="text-xs text-dim tabular-nums whitespace-nowrap">{r.note}</span>}<ChevronRight size={15} className="text-dim shrink-0 rtl:rotate-180" /></button>)}</nav>
      {fresh.current === tag ? <Editor key={[by, cur, role.permissions, role.hidden_menus, person?.hidden, person?.shown].join('|')} role={role} person={person} others={list.filter(r => r.id !== role.id)} onDirty={setDirty} keep={keep} /> : <Spinner />}</div>}
      <p className="mt-4 text-xs text-dim">{t('Switching a menu off removes it and closes its page. What a role may read or change in the database is set under Roles and permissions.')}</p></div></Page>
}
