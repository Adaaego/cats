export default function FormField({
  label,
  type = "text",
  name,
  value,
  onChange,
  placeholder,
  required = false,
  children,
  step,
  min,
}) {
  return (
    <div className="min-w-0">
      <label className="block text-sm font-medium text-foreground mb-2">
        {label} {required && <span className="text-destructive">*</span>}
      </label>

      {children ? (
        children
      ) : (
        // Safari date inputs can retain an intrinsic minimum width.
        // Constrain the input to its grid cell without hiding the native picker.
        <input
          type={type}
          name={name}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          required={required}
          step={step}
          min={min}
          className="block box-border w-full min-w-0 max-w-full px-4 py-2 border border-border rounded-md bg-input text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        />
      )}
    </div>
  );
}