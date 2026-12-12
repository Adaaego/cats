import { useState, useEffect, useRef } from "react";
import { ChevronDown, Loader2, ArrowLeft, Network, ImagePlus, CreditCard, Upload, Trash2 } from "lucide-react";
import {
  COUNTRIES, DENOMINATIONS, ORGANIZATION_TYPES, ORGANIZATION_SIZES,
  ORGANIZATION_STATUS, DEFAULT_ORGANIZATION_VALUES, getAdministrativeAreas,
  getAdministrativeAreaLabel, getAdministrativeAreaName, getCountryLabel,
  getDenominationLabel, getEcclesiasticalAreas, getEcclesiasticalAreaLabel,
  getOrganizationTypeConfig, getOrganizationTypeLabel, getChildOrganizationTypeOptions, canAddChildOrganization,
} from "../../Lib/organizationConfig";
import { createOrganization, updateOrganization, uploadOrganizationLogo, removeOrganizationLogo, validateOrganizationLogo } from "../../Lib/organizationService";

const CONTROL = "w-full min-w-0 rounded-xl border border-input bg-background px-4 py-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:opacity-60";

const Section = ({ title, description, children }) => (
  <section className="grid gap-6 border-b border-border px-5 py-8 sm:px-8 lg:grid-cols-[minmax(200px,1fr)_minmax(0,2fr)] lg:gap-12">
    <div className="space-y-2">
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
    </div>
    <div className="min-w-0 space-y-5">{children}</div>
  </section>
);

const Field = ({ label, required, children }) => (
  <label className="grid gap-1.5 text-sm font-medium">
    <span>{label}{required && <span className="text-destructive"> *</span>}</span>
    {children}
  </label>
);
const Select = ({ options, placeholder = "Select", ...props }) => (
  <span className="relative block">
    <select className={`${CONTROL} appearance-none`} style={{ paddingRight: "2.25rem" }} {...props}>
      <option value="">{placeholder}</option>
      {options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
    </select>
    <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
  </span>
);
const Choices = ({ label, options, value, onChange }) => (
  <div role="group" aria-label={label} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
    {options.map((option) => (
      <button key={option.value} type="button" aria-pressed={value === option.value}
        onClick={() => onChange(option.value)}
        className={`flex min-h-14 items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm font-medium transition ${value === option.value ? "border-primary bg-secondary text-primary" : "border-input hover:border-primary"}`}>
        {option.label}
      </button>
    ))}
  </div>
);
// Inherit only values actually defined by the parent.
const inherit = (parent) => ({
  parentId: parent.id, denomination: parent.denomination,
  countryCode: parent.countryCode || "", administrativeArea: parent.administrativeArea || "",
  ecclesiasticalArea: parent.ecclesiasticalArea || "",
});
const OrganizationForm = ({ organization = null, parentOrganization = null, organizations = [], onClose, onSuccess }) => {
  const editing = Boolean(organization?.id);
  const [values, setValues] = useState(() => ({ ...DEFAULT_ORGANIZATION_VALUES,
    ...(editing ? Object.fromEntries(Object.entries(DEFAULT_ORGANIZATION_VALUES).map(([key, fallback]) => [key, organization[key] ?? fallback])) : parentOrganization ? inherit(parentOrganization) : {}) }));
  const [savedResult, setSavedResult] = useState(null);
  const [logoFile, setLogoFile] = useState(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [preview, setPreview] = useState("");
  const [stage, setStage] = useState("");
  const fileInput = useRef(null);
  useEffect(() => {
    if (!logoFile) { setPreview(""); return; }
    const url = URL.createObjectURL(logoFile);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [logoFile]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const parent = (!editing && parentOrganization) || organizations.find((item) => item.id === values.parentId);
  const inherited = parent;
  const typeOptions = parent ? getChildOrganizationTypeOptions(parent.type, parent.denomination) : ORGANIZATION_TYPES;
  const logoSrc = preview || (!removeLogo ? organization?.logoUrl : "");
  const selectLogo = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      validateOrganizationLogo(file);
      setLogoFile(file);
      setRemoveLogo(false);
      setError("");
    } catch (err) { setError(err.message); }
  };
  const typeConfig = getOrganizationTypeConfig(values.type, values.denomination);
  const areaLabel = getAdministrativeAreaLabel(values.countryCode);
  const ecclesiasticalLabel = getOrganizationTypeLabel(typeConfig.ecclesiasticalAreaType) || "Ecclesiastical area";
  const ecclesiasticalOptions = getEcclesiasticalAreas(values.countryCode, values.denomination, typeConfig.ecclesiasticalAreaType);
  const parentOptions = organizations.filter((item) => canAddChildOrganization(item)).map((item) => ({ value: item.id, label: item.name }));
  const change = (field, value) => {
    setError("");
    setValues((previous) => {
      const next = { ...previous, [field]: value };
      if (field === "parentId") {
        const selected = organizations.find((item) => item.id === value);
        if (selected) {
          Object.assign(next, inherit(selected));
          if (!getChildOrganizationTypeOptions(selected.type, selected.denomination).some((option) => option.value === next.type)) {
            next.type = ""; next.size = ""; next.declaredChurchCount = "";
          }
        }
        else Object.assign(next, { parentId: null, denomination: "", countryCode: "", administrativeArea: "", ecclesiasticalArea: "" });
      }
      if (field === "countryCode") { next.administrativeArea = ""; next.ecclesiasticalArea = ""; }
      if (field === "denomination") { if (!parent) next.parentId = null; next.ecclesiasticalArea = ""; }
      if (field === "type") {
        next.size = ""; next.declaredChurchCount = "";
        const config = getOrganizationTypeConfig(value, next.denomination);
        const options = getEcclesiasticalAreas(next.countryCode, next.denomination, config.ecclesiasticalAreaType);
        if (!options.some((option) => option.value === next.ecclesiasticalArea)) next.ecclesiasticalArea = "";
      }
      return next;
    });
  };
  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setError("");
    const fail = (message) => setError(message);
    if (!editing && parent && (!canAddChildOrganization(parent) || !typeOptions.some((option) => option.value === values.type))) return fail("Select a permitted organisation type under an active parent.");
    if (!values.name.trim() || !values.type || !values.denomination) return fail("Enter a name, type and denomination.");
    if (typeConfig.requiresCountry && !values.countryCode) return fail("Country is required.");
    if (typeConfig.requiresAdministrativeArea && !values.administrativeArea) return fail(`${areaLabel} is required.`);
    if (typeConfig.requiresEcclesiasticalArea && !values.ecclesiasticalArea) return fail(`${ecclesiasticalLabel} is required.`);
    if (typeConfig.requiresSize && !values.size) return fail("Select an organisation size.");
    const count = typeConfig.allowsChurchCount && String(values.declaredChurchCount ?? "").trim() !== "" ? Number(values.declaredChurchCount) : null;
    if (count !== null && (!Number.isSafeInteger(count) || count < 0)) return fail("Enter a valid whole number of affiliated churches.");
    const payload = { ...values, name: values.name.trim(), parentId: values.parentId || null,
      size: typeConfig.requiresSize ? values.size : null, declaredChurchCount: count,
      address: values.address.trim(), contactEmail: values.contactEmail.trim(), contactPhone: values.contactPhone.trim() };
    setSaving(true);
    let result = savedResult;
    try {
      setStage("Saving organisation…");
      if (!result) {
        result = editing ? await updateOrganization(organization.id, payload) : await createOrganization(payload);
        setSavedResult(result);
      }
      const id = result.organizationId || organization?.id;
      if (logoFile) {
        setStage("Uploading logo…");
        await uploadOrganizationLogo(id, logoFile);
      } else if (removeLogo && editing) {
        setStage("Removing logo…");
        await removeOrganizationLogo(id);
      }
      onSuccess?.(result);
    } catch (err) {
      setError(result ? `Organisation saved, but branding could not be completed: ${err.message || "Unknown error"}. Retry or continue without changing the logo.` : err.message || "Unable to save organisation.");
    } finally { setSaving(false); setStage(""); }
  };
  const location = [getAdministrativeAreaName(parent?.countryCode, parent?.administrativeArea), getCountryLabel(parent?.countryCode)].filter(Boolean).join(", ");
  const inheritedEcclesiastical = inherited?.ecclesiasticalArea && ecclesiasticalOptions.some((option) => option.value === inherited.ecclesiasticalArea);

  return (
    <div className="w-full min-w-0 space-y-6">
      {onClose && <button type="button" disabled={saving} onClick={onClose} className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary"><ArrowLeft size={17} /> Back</button>}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="page-heading">{editing ? "Edit organisation" : parent ? "Add affiliated organisation" : "Create organisation"}</h1><p className="page-description">{editing ? `Manage ${organization.name}` : parent ? `Register an organisation under ${parent.name}.` : "Register and configure a new organisation on the platform."}</p></div>
      </header>
      <form onSubmit={submit} className="surface-card w-full overflow-hidden">
        <fieldset disabled={saving} className="min-w-0">
          <fieldset disabled={Boolean(savedResult)} className="min-w-0">
          <Section title="Affiliation" description="Define where this organisation belongs in your network.">
            {!editing && !parentOrganization && <Field label="Parent organisation (optional)"><Select options={parentOptions} value={values.parentId || ""} placeholder="Independent organisation" onChange={(e) => change("parentId", e.target.value || null)} /></Field>}
            {parent ? <div className="flex items-start gap-4 rounded-xl border border-border bg-secondary p-5 text-secondary-foreground"><Network size={22} className="mt-1 shrink-0"/><div><p className="text-xs font-medium">Parent organisation</p><p className="mt-1 text-base font-semibold">{parent.name}</p><p className="mt-1 text-sm">{[getDenominationLabel(parent.denomination), location, getEcclesiasticalAreaLabel(parent.countryCode, parent.denomination, parent.ecclesiasticalArea)].filter(Boolean).join(" · ")}</p>{!editing && <p className="mt-2 text-xs">Available affiliation details are inherited automatically.</p>}</div></div> : editing && <p className="text-sm text-muted-foreground">{values.parentId ? "Parent organisation unavailable" : "Independent organisation"}</p>}
          </Section>
          <Section title="Organisation details" description="Set the official name, classification and size of the organisation.">
            <Field label="Organisation name" required><input className={CONTROL} required value={values.name} onChange={(e) => change("name", e.target.value)} placeholder="e.g. St. Monica Parish" /></Field>
            {editing ? <div className="grid gap-4 sm:grid-cols-2"><div><p className="text-sm text-muted-foreground">Denomination</p><p className="mt-1 font-medium">{getDenominationLabel(values.denomination)}</p></div><div><p className="text-sm text-muted-foreground">Organisation type</p><p className="mt-1 font-medium">{getOrganizationTypeLabel(values.type)}</p></div></div> : <div className="grid gap-5 sm:grid-cols-2">
              {!inherited?.denomination && <Field label="Denomination" required><Select options={DENOMINATIONS} required value={values.denomination} onChange={(e) => change("denomination", e.target.value)} /></Field>}
              <Field label="Organisation type" required><Select options={typeOptions} required value={values.type} onChange={(e) => change("type", e.target.value)} /></Field>
            </div>}
            {values.type && typeConfig.requiresSize && <div className="space-y-3"><p className="text-sm font-medium">Organisation size <span className="text-destructive">*</span></p><Choices label="Organisation size" options={ORGANIZATION_SIZES} value={values.size} onChange={(value) => change("size", value)} /></div>}
            {values.type && typeConfig.allowsChurchCount && <Field label="Total affiliated churches (optional)"><input type="number" min="0" step="1" className={CONTROL} value={values.declaredChurchCount} onChange={(e) => change("declaredChurchCount", e.target.value)} placeholder="If known" /><span className="text-xs font-normal text-muted-foreground">Includes churches not yet registered on the platform.</span></Field>}
          </Section>
          {values.type && <Section title="Location" description="Provide geographical details and an optional physical address.">
            <div className="grid gap-5 sm:grid-cols-2">
              {!inherited?.countryCode && <Field label="Country" required={typeConfig.requiresCountry}><Select options={COUNTRIES} required={typeConfig.requiresCountry} value={values.countryCode} onChange={(e) => change("countryCode", e.target.value)} /></Field>}
              {values.countryCode && !inherited?.administrativeArea && <Field label={areaLabel} required={typeConfig.requiresAdministrativeArea}><Select options={getAdministrativeAreas(values.countryCode)} required={typeConfig.requiresAdministrativeArea} value={values.administrativeArea} onChange={(e) => change("administrativeArea", e.target.value)} /></Field>}
              {values.countryCode && values.denomination && !inheritedEcclesiastical && (typeConfig.requiresEcclesiasticalArea || values.ecclesiasticalArea) && <Field label={ecclesiasticalLabel} required={typeConfig.requiresEcclesiasticalArea}><Select options={ecclesiasticalOptions} required={typeConfig.requiresEcclesiasticalArea} value={values.ecclesiasticalArea} onChange={(e) => change("ecclesiasticalArea", e.target.value)} /></Field>}
            </div>
            <Field label="Physical address (optional)">
              <textarea className={CONTROL} rows={3} maxLength={500} value={values.address} onChange={(e) => change("address", e.target.value)} placeholder="Enter the organisation’s physical address" />
            </Field>
          </Section>}
          </fieldset>
          <Section title="Branding" description="The official logo will identify this organisation throughout the platform.">
            <div className="flex flex-wrap items-center gap-5">
              <div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-dashed border-input bg-muted text-muted-foreground">
                {logoSrc ? <img src={logoSrc} alt="Organisation logo preview" className="h-full w-full object-contain" /> : <ImagePlus size={30} />}
              </div>
              <div className="min-w-0 space-y-3">
                <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={selectLogo} />
                <p className="text-sm font-medium">Organisation logo (optional)</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => fileInput.current?.click()} className="inline-flex items-center gap-2 rounded-xl border border-input px-4 py-2.5 text-sm font-medium hover:bg-muted"><Upload size={16} />{logoSrc ? "Replace logo" : "Choose logo"}</button>
                  {(logoFile || organization?.logoUrl || organization?.logoPath) && !removeLogo && <button type="button" onClick={() => { setLogoFile(null); setRemoveLogo(Boolean(organization?.logoUrl || organization?.logoPath)); setError(""); }} className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm text-destructive hover:bg-destructive-soft"><Trash2 size={16} /> Remove</button>}
                  {removeLogo && <button type="button" onClick={() => setRemoveLogo(false)} className="text-sm font-medium text-primary">Undo removal</button>}
                </div>
                <p className="text-xs text-muted-foreground">PNG, JPEG or WebP. Maximum 2 MB. Saved with your changes.</p>
                {logoFile && <p className="break-all text-xs text-muted-foreground">{logoFile.name}</p>}
              </div>
            </div>
          </Section>
          <fieldset disabled={Boolean(savedResult)} className="min-w-0">
          <Section title="Contact information" description="Optional official contact details for this organisation.">
            <div className="grid gap-5 sm:grid-cols-2"><Field label="Email address"><input type="email" className={CONTROL} value={values.contactEmail} onChange={(e) => change("contactEmail", e.target.value)} placeholder="office@example.com" /></Field><Field label="Phone number"><input type="tel" className={CONTROL} value={values.contactPhone} onChange={(e) => change("contactPhone", e.target.value)} placeholder="+233" /></Field></div>
          </Section>
          <Section title="Subscription" description="Manage the commercial arrangement separately from organisation status.">
            <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-4"><CreditCard size={21} className="shrink-0 text-muted-foreground"/><div><p className="text-sm font-medium">Subscription configuration pending</p><p className="mt-1 text-sm text-muted-foreground">Plans and billing arrangements will be connected in the subscription management phase.</p></div></div>
          </Section>
          </fieldset>
        </fieldset>
        {savedResult && !saving && <button type="button" onClick={() => onSuccess?.(savedResult)} className="mx-5 mt-5 text-sm font-medium text-primary sm:mx-8">Continue without changing logo</button>}
        {error && <p role="alert" className="mx-5 mt-5 rounded-xl bg-destructive-soft p-4 text-sm text-destructive sm:mx-8">{error}</p>}
        <footer className="flex flex-wrap items-center justify-between gap-4 px-5 py-6 sm:px-8"><p className="text-sm text-muted-foreground">* Required fields</p><div className="flex flex-wrap gap-3">{onClose && <button type="button" disabled={saving} onClick={onClose} className="rounded-xl border border-input px-5 py-3 text-sm font-medium hover:bg-muted disabled:opacity-50">Cancel</button>}<button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50">{saving && <Loader2 size={16} className="animate-spin" />}{saving ? stage : savedResult ? "Retry branding" : editing ? "Save changes" : "Create organisation"}</button></div></footer>
      </form>
    </div>
  );
};
export default OrganizationForm;
