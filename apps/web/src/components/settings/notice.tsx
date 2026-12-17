export function Notice({ error, done }: { error: string; done: string }) {
  if (error)
    return (
      <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger-ink">
        {error}
      </p>
    );
  if (done)
    return (
      <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">
        {done}
      </p>
    );
  return null;
}
