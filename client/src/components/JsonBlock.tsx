export function JsonBlock({ value }: { value: unknown }) {
  return (
    <div className="payload-preview standalone">
      <div className="code-head">REQUEST DATA</div>
      <pre>{JSON.stringify(value || {}, null, 2)}</pre>
    </div>
  );
}
