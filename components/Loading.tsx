type Props = {
  label: string;
  compact?: boolean;
  layout: 'entries' | 'comparison' | 'form' | 'text' | 'photo' | 'navigation';
};

export function Loading({ label, layout, compact }: Props) {
  return (
    <div role="status" className={`loading-${layout}`}>
      <span className="visually-hidden">{label}</span>
      {layout === 'entries' ? (compact ? [45] : [64, 45, 78, 52, 69]).map(width => (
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
      ) : layout === 'text' ? (
        <div aria-hidden="true">
          <span className="skeleton loading-line" />
          <span className="skeleton loading-line" />
        </div>
      ) : layout === 'photo' ? (
        <div className="skeleton editor-photo-preview" aria-hidden="true" />
      ) : layout === 'navigation' ? (
        <span className="skeleton loading-line" aria-hidden="true" />
      ) : (
        <div className="entry-diff-comparison" aria-hidden="true">
          {['before', 'after'].map(side => (
            <div className="loading-comparison-side" key={side}>
              <span className="skeleton" />
              <span className="skeleton" />
              <span className="skeleton" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
