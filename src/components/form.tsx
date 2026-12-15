import { useId, type InputHTMLAttributes, type ReactNode } from 'react';

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  name: string;
  error?: string | undefined;
  hint?: ReactNode;
}

/** Campo de texto con etiqueta y mensaje de error accesible (aria-invalid + aria-describedby). */
export function TextField({ label, error, hint, className, ...input }: TextFieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-semibold">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={message ? messageId : undefined}
        className="mt-1 w-full rounded-xl border border-ink/15 bg-cream px-3 py-2 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-100 aria-invalid:border-coral"
        {...input}
      />
      {message ? (
        <p id={messageId} className={`mt-1 text-xs ${error ? 'text-coral' : 'text-ink/60'}`}>
          {message}
        </p>
      ) : null}
    </div>
  );
}

export function FormAlert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-xl bg-coral/10 px-3 py-2 text-sm font-semibold text-coral">
      {children}
    </p>
  );
}

export function SubmitButton({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-xl bg-brand-700 py-2.5 font-bold text-white transition hover:bg-brand-900 disabled:opacity-60"
    >
      {pending ? 'Un momento…' : children}
    </button>
  );
}

export function AuthCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto mt-10 max-w-sm rounded-3xl bg-white p-8 shadow-sm">
      <h1 className="text-2xl font-extrabold">{title}</h1>
      <p className="mt-1 text-sm text-ink/75">{subtitle}</p>
      {children}
    </div>
  );
}
