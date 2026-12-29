import { Component, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider } from './lib/auth'
import { Feedback } from './components/ui'
import { isOffline } from './lib/offline'

// Without the pause, a part of a page that shows only once its answer is there would ask again and again while the connection is away
export const makeClient = () => new QueryClient({ defaultOptions: { mutations: { networkMode: 'always' }, queries: { networkMode: 'always', staleTime: 20000, retryOnMount: q => Date.now() - q.state.errorUpdatedAt > 3000, retry: (n, e: any) => n < 2 && !e?.code && !isOffline(), refetchOnWindowFocus: true } } })
const client = makeClient()
class Catch extends Component<{ children: ReactNode }, { e?: Error }> { state: { e?: Error } = {}; static getDerivedStateFromError(e: Error) { return { e } } render() { return this.state.e ? <div className="min-h-screen grid place-items-center p-6 text-center"><div><h1 className="text-xl font-semibold mb-2">Something went wrong</h1><p className="text-dim mb-4">{this.state.e.message}</p><button className="bg-brand text-brand-ink rounded-lg px-4 h-10" onClick={() => location.reload()}>Reload</button></div></div> : this.props.children } }
export const Providers = ({ children, qc = client }: { children: ReactNode; qc?: QueryClient }) => <Catch><QueryClientProvider client={qc}><Feedback><AuthProvider>{children}</AuthProvider></Feedback></QueryClientProvider></Catch>
