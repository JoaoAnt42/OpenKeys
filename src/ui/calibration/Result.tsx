export function Result({ kind, children }: { kind: 'good' | 'warn' | 'bad' | 'info'; children: React.ReactNode }) {
  return (
    <div className={`notice ${kind}`} style={{ marginTop: 12 }}>
      {children}
    </div>
  );
}
