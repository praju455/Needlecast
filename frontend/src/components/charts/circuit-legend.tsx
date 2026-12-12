const featureMaps = new Map([
  ["angle", { label: "Angle", description: "Encodes each feature as a rotation on its own qubit." }],
  ["zz", { label: "ZZ", description: "Encodes interactions between neighboring feature pairs." }],
  ["iqp", { label: "IQP", description: "Uses phase interactions between all feature pairs, with Hadamard layers." }],
]);

function featureMap(name: string) {
  return featureMaps.get(name.toLowerCase().replace(/ map$/, ""));
}

export function circuitMapLabel(name: string) {
  return featureMap(name)?.label ?? name;
}

export function CircuitLegend({ names, transpiled = true }: { names: readonly string[]; transpiled?: boolean }) {
  const maps = names.flatMap((name) => {
    const map = featureMap(name);
    return map ? [map] : [];
  });

  return (
    <div className="space-y-2 rounded-xs border border-rule bg-surface px-3 py-2.5 text-xs text-muted">
      {maps.length > 0 && (
        <dl aria-label="Circuit map legend" className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
          {maps.map(({ label, description }) => (
            <div key={label} className="contents">
              <dt className="font-mono font-medium text-ink">{label}</dt>
              <dd className="m-0">{description}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="m-0">
        <strong className="font-medium text-ink">Raw depth</strong> counts gate layers in the original circuit.
        {transpiled && (
          <> <strong className="font-medium text-ink">Transpiled depth</strong> counts layers after compiling for the target qubit layout.</>
        )}
      </p>
    </div>
  );
}
