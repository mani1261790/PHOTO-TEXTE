type Props = {
  label: string;
  layout: 'entries' | 'comparison' | 'form';
};

export function Loading({ label, layout }: Props) {
  return (
    <div role="status" className={`loading-${layout}`}>
      <span className="visually-hidden">{label}</span>
      {layout === 'entries' ? [64, 45, 78, 52, 69].map(width => (
        <div className="loading-entry" aria-hidden="true" key={width}>
          <span className="entry-cover skeleton" />
          <span className="entry-summary-copy">
            <span className="skeleton loading-line" style={{ width: `${width}%` }} />
            <span className="skeleton loading-line" />
          </span>
        </div>
      )) : layout === 'form' ? (
        <div className="card" aria-hidden="true">
          <span className="skeleton loading-line" />
          <span className="skeleton loading-field" />
          <span className="skeleton loading-field" />
        </div>
      ) : <span className="skeleton loading-line" aria-hidden="true" />}
    </div>
  );
}
