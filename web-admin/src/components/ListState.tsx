export function ListState({ loading, error, empty, emptyText }: { loading: boolean; error: string | null; empty: boolean; emptyText: string }) {
  if (loading) return <div className="aq-state">Cargando...</div>
  if (error) return <div className="aq-state error">Error: {error}</div>
  if (empty) return <div className="aq-state">{emptyText}</div>
  return null
}
