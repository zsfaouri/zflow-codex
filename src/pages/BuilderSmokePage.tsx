export function BuilderSmokePage() {
  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        background: '#0a0a0b',
        color: '#f8f9fa',
        fontFamily: 'Inter, system-ui, sans-serif',
        padding: 24,
      }}
    >
      <section
        style={{
          width: 'min(520px, 100%)',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 8,
          background: '#111114',
          padding: 28,
        }}
      >
        <h1 style={{ margin: '0 0 12px', fontSize: 28, lineHeight: 1.15 }}>
          Builder smoke test
        </h1>
        <p style={{ margin: '0 0 8px', color: '#ced4da', fontSize: 15 }}>
          Selected builder/model: codex
        </p>
        <p style={{ margin: 0, color: '#69db7c', fontSize: 15, fontWeight: 700 }}>
          Build path verified
        </p>
      </section>
    </main>
  )
}
