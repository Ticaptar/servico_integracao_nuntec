export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand-wrap ${compact ? "compact" : ""}`}>
      <div className="brand-mark" aria-hidden>
        <span className="petal p1" />
        <span className="petal p2" />
        <span className="petal p3" />
        <span className="petal p4" />
        <span className="petal p5" />
        <span className="petal p6" />
      </div>
      <div>
        <h1 className="brand-title">servico_integracao_nuntec</h1>
        <p className="brand-subtitle">REALIZADO POR DEPARTAMENTO</p>
      </div>
    </div>
  );
}
