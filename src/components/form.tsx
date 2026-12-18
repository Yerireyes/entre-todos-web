import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';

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

interface SelectOption {
  value: string;
  label: string;
}

/** Opciones agrupadas bajo un título (`<optgroup>`). */
interface SelectOptionGroup {
  label: string;
  options: ReadonlyArray<SelectOption>;
}

interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  name: string;
  options: ReadonlyArray<SelectOption | SelectOptionGroup>;
  error?: string | undefined;
  hint?: ReactNode;
}

/** Lista desplegable con etiqueta y mensaje de error accesible, igual que `TextField`. */
export function SelectField({
  label,
  options,
  error,
  hint,
  className,
  ...select
}: SelectFieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-semibold">
        {label}
      </label>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={message ? messageId : undefined}
        className="mt-1 w-full rounded-xl border border-ink/15 bg-cream px-3 py-2 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-100 aria-invalid:border-coral"
        {...select}
      >
        {options.map((option) =>
          'options' in option ? (
            <optgroup key={option.label} label={option.label}>
              {option.options.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </optgroup>
          ) : (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ),
        )}
      </select>
      {message ? (
        <p id={messageId} className={`mt-1 text-xs ${error ? 'text-coral' : 'text-ink/60'}`}>
          {message}
        </p>
      ) : null}
    </div>
  );
}

/** Botón principal de una acción dentro de una tarjeta (Guardar, Añadir…). */
export const buttonPrimary =
  'rounded-xl bg-brand-700 px-4 py-2 text-sm font-bold text-white transition hover:bg-brand-900 disabled:opacity-60';
/** Botón secundario, sin fondo (Cancelar, Editar…). */
export const buttonSecondary =
  'rounded-xl px-4 py-2 text-sm font-bold text-ink/70 transition hover:bg-ink/5 disabled:opacity-60';
/** Botón de acción de una fila de una lista: más pequeño que los de un formulario. */
export const buttonSmall =
  'rounded-lg px-2.5 py-1 text-xs font-bold text-ink/70 transition hover:bg-ink/5 disabled:opacity-60';

export function FormAlert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-xl bg-coral/10 px-3 py-2 text-sm font-semibold text-coral">
      {children}
    </p>
  );
}

export function SubmitButton({
  pending,
  disabled = false,
  children,
}: {
  pending: boolean;
  /** Además de mientras se envía, p. ej. durante la espera tras demasiados intentos. */
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className="w-full rounded-xl bg-brand-700 py-2.5 font-bold text-white transition hover:bg-brand-900 disabled:opacity-60"
    >
      {pending ? 'Un momento…' : children}
    </button>
  );
}

/** Tarjeta centrada para formularios de una sola columna (login, registro, alta de familia). */
export function FormCard({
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
