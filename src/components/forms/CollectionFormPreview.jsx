import { useState } from "react";
import { ArrowLeft, Sun, CalendarDays, Wallet, Users, ChevronDown, CheckCircle } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import FormField from "./FormField";

/*
 * Mirrors the existing service entry layouts using their actual CSS tokens and
 * FormField component. The preview deliberately has no Firebase dependencies:
 * sample amounts, attendance and wallet selection live only in React state.
 * Keep the layout aligned with the recording forms when they become dynamic.
 */
export default function CollectionFormPreview({ fields, midweek, onBack }) {
  const [formData, setFormData] = useState({ date: midweek ? "2026-12-16" : "2026-12-13", recordedBy: "Parish Administrator", serviceType: "midweek", eventName: "", serviceNumber: "1", sourceWalletId: "", numberChildren: "", numberAdults: "" });
  const handleInputChange = e => { const {name,value} = e.target; setFormData(old => ({...old,[name]:value})); };
  const totalAmount = fields.filter(f => f.isActive).reduce((sum,f) => sum + (Number(formData[f.id]) || 0), 0);
  const offeringAmount = totalAmount;
  const numberAdults = Number(formData.numberAdults) || 0;
  const numberChildren = Number(formData.numberChildren) || 0;
  const totalAttendance = numberAdults + numberChildren;
  const walletList = [{id:"preview-wallet",name:"Sample wallet"}];
  const selectedWallet = walletList.find(w => w.id === formData.sourceWalletId);
  const attendanceReady = true, linked = null, isLoading = false, loadingWallets = false, errorMsg = "", successMsg = "";
  const setErrorMsg = () => {};
  const reduceMotion = useReducedMotion();
  const serviceDay = formData.date ? new Date(`${formData.date}T12:00:00`).toLocaleDateString("en-GH",{weekday:"long"}) : "";
  const validServiceDate = (date,type) => type === "special" || (date && ![0,6].includes(new Date(`${date}T12:00:00`).getDay()));
  if (!midweek) {
  return (
    <div className="w-full flex flex-col items-center px-2 py-4 sm:px-4 sm:py-6 animate-page-enter">
      <div className="w-full max-w-3xl mb-4">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-primary hover:text-primary/80 font-semibold text-sm transition-colors"
        >
          <ArrowLeft size={15} /> Back to fields
        </button>
      </div>

      <div className="w-full max-w-3xl surface-card p-4 sm:p-8">
        <div className="flex items-center justify-between gap-4 mb-6"><div><p className="eyebrow mb-2">Worship &amp; fellowship</p><h2 className="page-heading">
          Sunday Service Entry
        </h2>
        <p className="page-description mt-2">
          Record service offerings and congregation attendance.
        </p></div><span className="icon-container bg-warning-soft text-warning shrink-0"><Sun size={24} /></span></div>

        <form onSubmit={e => e.preventDefault()} className="space-y-8">
          <div className="space-y-4"><h3 className="section-heading flex items-center gap-3"><span className="icon-container bg-warning-soft text-warning"><CalendarDays size={20} /></span>Service details</h3>
          <FormField
            label="Service Date"
            type="date"
            name="date"
            value={formData.date}
            onChange={handleInputChange}
            required
          /></div>

          <FormField label="Recorded by" name="recordedBy" type="text" value={formData.recordedBy} onChange={handleInputChange} required />

          <div className="border-t border-border pt-6">
            <h3 className="section-heading flex items-center gap-3 mb-4"><span className="icon-container bg-success-soft text-success"><Wallet size={20} /></span>
              Financial information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {fields.filter(field => field.isActive).map(field => (
                <FormField key={field.id} label={`${field.name} (GHS)`} type="number" name={field.id} value={formData[field.id] ?? ""} onChange={handleInputChange} placeholder="0.00" />
              ))}
            </div>
            <div className="space-y-4 mt-4">
              <div className="space-y-1.5">
                <label htmlFor="sunday-wallet" className="text-sm font-medium text-foreground">Destination Wallet</label>
                <div className="relative">
                  <select
                    id="sunday-wallet"
                    name="sourceWalletId"
                    value={formData.sourceWalletId}
                    onChange={handleInputChange}
                    disabled={isLoading || loadingWallets || walletList.length === 0}
                    className="w-full h-11 px-4 pr-10 border border-input rounded-lg bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-primary appearance-none text-sm transition-colors disabled:opacity-50"
                    required
                  >
                    <option value="">
                      {loadingWallets
                        ? "Loading wallets..."
                        : walletList.length === 0
                        ? "No wallets available"
                        : "Select destination wallet"}
                    </option>
                    {walletList.map((wallet) => (
                      <option key={wallet.id} value={wallet.id}>
                        {wallet.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={16}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
                  />
                </div>
              </div>

              <div className="balance-card p-5 sm:p-6" aria-live="polite">
                <div className="flex items-center justify-between gap-3"><p className="text-xs font-semibold uppercase tracking-wider text-white/80">Total money recorded</p><Wallet size={20} /></div>
                <p className="financial-value text-2xl sm:text-3xl mt-2 break-words">GHS {totalAmount.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                <p className="text-sm text-white/80 mt-2">{selectedWallet ? `Funds will be added to ${selectedWallet.name} when saved.` : "Select a destination wallet to allocate these funds."}</p>
              </div>
            </div>
          </div>

          <div className="border-t border-border pt-6">
            <h3 className="section-heading flex items-center gap-3 mb-4"><span className="icon-container bg-warning-soft text-warning"><Users size={20} /></span>
              Attendance
            </h3>
            <label className="block text-sm mb-3">Service number
              <select className="ml-2 rounded-lg border border-border bg-background p-2" name="serviceNumber" value={formData.serviceNumber} onChange={handleInputChange}>
                {[1,2,3,4,5].map(n => <option key={n} value={String(n)}>{["1st service", "2nd service", "3rd service", "4th service", "5th service"][n - 1]}</option>)}
              </select>
            </label>
            <p className="text-sm text-muted-foreground mb-3">{!attendanceReady ? "Loading attendance…" : linked ? (linked.status === "closed" ? "Final attendance from shared session" : "Provisional attendance — updates when closed") : "No session yet. Enter counts to finalise manually, or leave blank if not recorded."}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Number of Children">
                <input type="number" name="numberChildren" min="0" max="100000" step="1" value={!attendanceReady ? "" : linked ? numberChildren : formData.numberChildren} onChange={handleInputChange} disabled={!!linked || !attendanceReady} className="w-full px-4 py-2 border border-border rounded-md bg-input text-foreground disabled:opacity-70" />
              </FormField>
              <FormField label="Number of Adults">
                <input type="number" name="numberAdults" min="0" max="100000" step="1" value={!attendanceReady ? "" : linked ? numberAdults : formData.numberAdults} onChange={handleInputChange} disabled={!!linked || !attendanceReady} className="w-full px-4 py-2 border border-border rounded-md bg-input text-foreground disabled:opacity-70" />
              </FormField>
              <div className="sm:col-span-2 flex items-center gap-3 rounded-xl bg-secondary p-4 text-secondary-foreground" aria-live="polite">
                <span className="icon-container bg-accent text-primary shrink-0"><Users size={22} /></span>
                <div className="flex-1"><p className="text-xs font-semibold uppercase tracking-wide">Total attendance</p><p className="text-xs text-muted-foreground mt-1">Children and adults combined</p></div>
                <p className="financial-value text-2xl sm:text-3xl">{!attendanceReady ? "Loading…" : !linked && formData.numberAdults === "" && formData.numberChildren === "" ? "Not recorded" : totalAttendance.toLocaleString("en-GH")}</p>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div role="alert" className="p-4 bg-destructive-soft border border-destructive/20 rounded-lg text-destructive text-sm font-medium">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div role="status" className="flex items-center gap-3 p-4 bg-success-soft border border-success/20 rounded-lg text-success text-sm font-medium">
              <CheckCircle size={18} className="flex-shrink-0" />
              {successMsg}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row gap-3 border-t border-border pt-6">
            <button
              type="button"
              onClick={onBack}
              className="flex-1 px-4 py-3 border border-border rounded-lg text-foreground hover:bg-muted transition-colors font-semibold text-sm"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={true}
              className="flex-[2] px-4 py-3 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm"
            >
              {isLoading ? "Saving..." : "Save Entry"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
  return (
    <div className="w-full flex flex-col items-center px-2 py-4 sm:px-4 sm:py-6 animate-page-enter">
      <div className="w-full max-w-3xl mb-4">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-primary hover:text-primary/80 font-semibold text-sm transition-colors"
        >
          <ArrowLeft size={15} /> Back to fields
        </button>
      </div>

      <div className="w-full max-w-3xl surface-card p-4 sm:p-8">
        <div className="flex items-center justify-between gap-4 mb-6"><div><p className="eyebrow mb-2">Worship &amp; fellowship</p><h2 className="page-heading">
          Service &amp; Event Entry
        </h2>
        <p className="page-description mt-2">
          Record offerings and attendance for other church services and events.
        </p></div><span className="icon-container bg-[#E8E5F2] text-[#6F6295] dark:bg-[#393349] dark:text-[#C2B4E5] shrink-0"><CalendarDays size={24} /></span></div>

        <form onSubmit={e => e.preventDefault()} className="space-y-8">
          <div className="space-y-4"><h3 className="section-heading flex items-center gap-3"><span className="icon-container bg-[#E8E5F2] text-[#6F6295] dark:bg-[#393349] dark:text-[#C2B4E5]"><CalendarDays size={20} /></span>Service &amp; event details</h3>
          {/* Keep both service options compact and equally sized on narrow screens. */}
          <div className="relative grid grid-cols-2 gap-1 rounded-xl bg-secondary p-1" role="group" aria-label="Service type">
            <motion.div aria-hidden="true" className="absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-lg bg-primary" animate={{ x: formData.serviceType === "special" ? "100%" : "0%" }} transition={{ duration: reduceMotion ? 0 : 0.22 }} />
            {[["midweek", "Midweek Service"], ["special", "Special Service / Event"]].map(([type,label]) => <button key={type} type="button" disabled={isLoading} aria-pressed={formData.serviceType === type} onClick={() => {setFormData(prev => ({...prev, serviceType:type, numberAdults:"", numberChildren:""})); setErrorMsg("");}} className={`relative z-10 min-w-0 min-h-11 rounded-lg px-1.5 py-1.5 text-xs leading-tight font-semibold transition-colors sm:px-2 sm:text-sm ${formData.serviceType === type ? "text-primary-foreground" : "text-foreground"}`}>{label}</button>)}
          </div>
          <AnimatePresence initial={false}>{formData.serviceType === "special" && <motion.div key="event" initial={{opacity:0,height:0}} animate={{opacity:1,height:"auto"}} exit={{opacity:0,height:0}} transition={{duration:reduceMotion?0:0.2}} className="overflow-hidden"><FormField label="Event name" name="eventName" value={formData.eventName} onChange={handleInputChange} required /></motion.div>}</AnimatePresence>
          {!validServiceDate(formData.date, formData.serviceType) && <p role="alert" className="text-sm text-destructive">Midweek services can only be recorded Monday to Friday.</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField
            label="Service / Event Date"
            type="date"
            name="date"
            value={formData.date}
            onChange={handleInputChange}
            required
          />
          <div className="space-y-1.5"><p className="text-sm font-medium">Day of the week</p><div className="flex h-11 items-center gap-2 rounded-lg bg-secondary px-4 text-sm font-semibold text-secondary-foreground"><CalendarDays size={16} />{serviceDay || "Select a date"}</div><p className="text-xs text-muted-foreground">Automatically determined from the date.</p></div>
          </div></div>

          <FormField label="Recorded by" name="recordedBy" type="text" value={formData.recordedBy} onChange={handleInputChange} required />

          <div className="border-t border-border pt-6">
            <h3 className="section-heading flex items-center gap-3 mb-4"><span className="icon-container bg-success-soft text-success"><Wallet size={20} /></span>
              Financial information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {fields.filter(field => field.isActive).map(field => (
                <FormField key={field.id} label={`${field.name} (GHS)`} type="number" name={field.id} value={formData[field.id] ?? ""} onChange={handleInputChange} placeholder="0.00" />
              ))}
              <div className="space-y-1.5">
                <label htmlFor="event-wallet" className="text-sm font-medium text-foreground">Destination Wallet</label>
                <div className="relative">
                  <select
                    id="event-wallet"
                    name="sourceWalletId"
                    value={formData.sourceWalletId}
                    onChange={handleInputChange}
                    disabled={isLoading || !!successMsg || loadingWallets || walletList.length === 0}
                    className="w-full h-11 px-4 pr-10 border border-input rounded-lg bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-primary appearance-none text-sm transition-colors disabled:opacity-50"
                    required
                  >
                    <option value="">
                      {loadingWallets
                        ? "Loading wallets..."
                        : walletList.length === 0
                        ? "No wallets available"
                        : "Select destination wallet"}
                    </option>
                    {walletList.map((wallet) => (
                      <option key={wallet.id} value={wallet.id}>
                        {wallet.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={16}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
                  />
                </div>
              </div>

              </div>
              <div className="balance-card mt-4 p-5 sm:p-6" aria-live="polite">
                <div className="flex items-center justify-between gap-3"><p className="text-xs font-semibold uppercase tracking-wider text-white/80">Total money recorded</p><Wallet size={20} /></div>
                <p className="financial-value text-2xl sm:text-3xl mt-2 break-words">GHS {offeringAmount.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                <p className="text-sm text-white/80 mt-2">{selectedWallet ? `Funds will be added to ${selectedWallet.name} when saved.` : "Select a destination wallet to allocate these funds."}</p>
              </div>
          </div>

          <div className="border-t border-border pt-6">
            <h3 className="section-heading flex items-center gap-3 mb-4"><span className="icon-container bg-[#E8E5F2] text-[#6F6295] dark:bg-[#393349] dark:text-[#C2B4E5]"><Users size={20} /></span>
              Attendance
            </h3>
            <label className="block text-sm mb-3">Service number
              <select className="ml-2 rounded-lg border border-border bg-background p-2" name="serviceNumber" value={formData.serviceNumber} onChange={handleInputChange}>
                {[1,2,3,4,5].map(n => <option key={n} value={String(n)}>{["1st service", "2nd service", "3rd service", "4th service", "5th service"][n - 1]}</option>)}
              </select>
            </label>
            <p className="text-sm text-muted-foreground mb-3">{!attendanceReady ? "Loading attendance…" : linked ? (linked.status === "closed" ? "Final attendance from shared session" : "Provisional attendance — updates when closed") : "No session yet. Enter counts to finalise manually, or leave blank if not recorded."}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Number of Children">
                <input type="number" name="numberChildren" min="0" max="100000" step="1" value={!attendanceReady ? "" : linked ? numberChildren : formData.numberChildren} onChange={handleInputChange} disabled={!!linked || !attendanceReady} className="w-full px-4 py-2 border border-border rounded-md bg-input text-foreground disabled:opacity-70" />
              </FormField>
              <FormField label="Number of Adults">
                <input type="number" name="numberAdults" min="0" max="100000" step="1" value={!attendanceReady ? "" : linked ? numberAdults : formData.numberAdults} onChange={handleInputChange} disabled={!!linked || !attendanceReady} className="w-full px-4 py-2 border border-border rounded-md bg-input text-foreground disabled:opacity-70" />
              </FormField>
              <div className="sm:col-span-2 flex items-center gap-3 rounded-xl bg-secondary p-4 text-secondary-foreground" aria-live="polite">
                <span className="icon-container bg-accent text-primary shrink-0"><Users size={22} /></span>
                <div className="flex-1"><p className="text-xs font-semibold uppercase tracking-wide">Total attendance</p><p className="text-xs text-muted-foreground mt-1">Children and adults combined</p></div>
                <p className="financial-value text-2xl sm:text-3xl">{!attendanceReady ? "Loading…" : !linked && formData.numberAdults === "" && formData.numberChildren === "" ? "Not recorded" : totalAttendance.toLocaleString("en-GH")}</p>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div role="alert" className="p-4 bg-destructive-soft border border-destructive/20 rounded-lg text-destructive text-sm font-medium">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div role="status" className="flex items-center gap-3 p-4 bg-success-soft border border-success/20 rounded-lg text-success text-sm font-medium">
              <CheckCircle size={18} className="flex-shrink-0" />
              {successMsg}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row gap-3 border-t border-border pt-6">
            <button
              type="button"
              onClick={onBack}
              className="flex-1 px-4 py-3 border border-border rounded-lg text-foreground hover:bg-muted transition-colors font-semibold text-sm"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={true}
              className="flex-[2] px-4 py-3 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm"
            >
              {isLoading ? "Saving..." : "Save Entry"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
