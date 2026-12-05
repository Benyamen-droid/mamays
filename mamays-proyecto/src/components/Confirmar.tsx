/* v6.0 · Confirmación antes de cambios de dinero, pagos o datos sensibles (y todo queda en el historial) */
import { useCallback, useState, type ReactNode } from 'react'
import { ShieldCheck } from 'lucide-react'
import { Button, Sheet } from './ui'

interface Pedido { titulo: string; detalle: ReactNode; boton?: string; peligro?: boolean; accion: () => Promise<unknown> | unknown }
export function useConfirmar() {
  const [p, setP] = useState<Pedido | null>(null)
  const [busy, setBusy] = useState(false)
  const pedir = useCallback((x: Pedido) => setP(x), [])
  const elemento = (
    <Sheet open={!!p} onClose={() => !busy && setP(null)} title={p?.titulo ?? ''}>
      <div className="text-[14px] text-cafe" data-testid="confirmar-detalle">{p?.detalle}</div>
      <p className="mt-3 flex items-center gap-2 rounded-xl bg-crema-200 px-3 py-2 text-[12.5px] text-gris"><ShieldCheck size={16} className="shrink-0 text-guinda" /> Este cambio queda registrado en el historial de acciones.</p>
      <div className="mt-4 space-y-2">
        <Button variant={p?.peligro ? 'danger' : 'primary'} loading={busy} data-testid="confirmar-si"
          onClick={async () => { if (!p) return; setBusy(true); try { await p.accion(); setP(null) } finally { setBusy(false) } }}>{p?.boton ?? 'Sí, confirmar'}</Button>
        <Button variant="tertiary" disabled={busy} onClick={() => setP(null)}>Cancelar</Button>
      </div>
    </Sheet>
  )
  return [elemento, pedir] as const
}
