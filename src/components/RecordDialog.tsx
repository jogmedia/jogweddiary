import { useEffect, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { ExpenseKindToggle } from "@/components/ExpenseKind";
import { kindOf, PERSONAL_CATEGORIES, isPersonalCategory } from "@/lib/expenses";

import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type Field = {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "textarea" | "select" | "email" | "tel" | "time" | "url";
  options?: { value: string; label: string }[];
  required?: boolean;
  placeholder?: string;
  full?: boolean;
  hint?: string;
  /** Return an error message string when invalid, otherwise null/undefined. */
  validate?: (value: any, values: Record<string, any>) => string | null | undefined;
  /** Transform the value right before submit (e.g. phone normalisation). */
  transform?: (value: any) => any;
  /** Select fields only: adds a "Custom…" option that reveals a free-text input. */
  allowCustom?: boolean;
  /** Select fields only: shows a "+" button that opens a create-new-option prompt. */
  onAddOption?: (
    name: string,
    extra: Record<string, any>,
  ) => string | null | void | Promise<string | null | void>;
  /** Title of the create-new-option dialog. */
  addOptionTitle?: string;
  /** Label of the create-new-option input. */
  addOptionLabel?: string;
  /** Placeholder of the create-new-option name input. */
  addOptionPlaceholder?: string;
  /** Submit label of the create-new-option dialog. */
  addOptionSubmitLabel?: string;
  /** Extra inputs shown in the create-new-option dialog. */
  addOptionFields?: {
    name: string;
    label: string;
    placeholder?: string;
    type?: "text" | "tel" | "email";
  }[];

};



export function RecordDialog({
  title,
  fields: suppliedFields,
  initial,
  trigger,
  submitLabel = "Save",
  onSubmit,
  open: controlledOpen,
  onOpenChange,
  extra,
  header,
  onReset,
  renderField,
  afterField,
}: {
  title: string;
  fields: Field[];
  initial?: Record<string, any>;
  trigger?: ReactNode;
  submitLabel?: string;
  onSubmit: (values: Record<string, any>) => Promise<unknown> | unknown;
  open?: boolean;
  onOpenChange?: (v: boolean) => void;
  /** Extra UI rendered below the standard fields (e.g. dynamic sub-sections). */
  extra?:
    | ReactNode
    | ((values: Record<string, any>, set: (name: string, value: any) => void) => ReactNode);
  /** Extra UI rendered at the very top of the dialog, above the fields. */
  header?:
    | ReactNode
    | ((values: Record<string, any>, set: (name: string, value: any) => void) => ReactNode);
  /** Called whenever the dialog opens, so parents can reset their own extra state. */
  onReset?: () => void;
  renderField?: (field: Field, values: Record<string, any>, set: (name: string, value: any) => void) => ReactNode;
  afterField?: (field: Field, values: Record<string, any>, set: (name: string, value: any) => void) => ReactNode;
}) {
  const [uncontrolled, setUncontrolled] = useState(false);
  const open = controlledOpen ?? uncontrolled;
  const setOpen = onOpenChange ?? setUncontrolled;
  const [values, setValues] = useState<Record<string, any>>(initial ?? {});
  const expenseForm = suppliedFields.some((f) => f.name === "expense_date") && suppliedFields.some((f) => f.name === "category");
  const autoKind = expenseForm && !header;
  const expenseKind = kindOf(values);
  const fields = autoKind ? suppliedFields.filter((f) => expenseKind !== "personal" || f.name !== "project_id").map((f) => f.name === "category" ? {
    ...f,
    options: expenseKind === "personal" ? PERSONAL_CATEGORIES : f.options?.filter((o) => !isPersonalCategory(o.value)),
    onAddOption: expenseKind === "personal" ? undefined : f.onAddOption,
  } : f) : suppliedFields;

  const [busy, setBusy] = useState(false);
  const [customMode, setCustomMode] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [addFor, setAddFor] = useState<string | null>(null);
  const [addName, setAddName] = useState("");
  const [addExtra, setAddExtra] = useState<Record<string, any>>({});
  const [addBusy, setAddBusy] = useState(false);
  const addField = fields.find((f) => f.name === addFor);



  useEffect(() => {
    if (open) {
      setValues(expenseForm ? { ...initial, expense_kind: kindOf(initial) } : initial ?? {});
      setErrors({});
      onReset?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = (name: string, v: any) => {
    setValues((p) => ({ ...p, [name]: v }));
    setErrors((p) => (p[name] ? { ...p, [name]: "" } : p));
  };

  const submitAddOption = async () => {
    if (!addFor || !addName.trim() || addBusy) return;
    setAddBusy(true);
    try {
      const result = await addField?.onAddOption?.(addName, addExtra);
      set(addFor, (result as string) || addName.trim());
      setAddFor(null);
      setAddName("");
      setAddExtra({});
    } finally {
      setAddBusy(false);
    }
  };



  const submit = async () => {
    const next: Record<string, string> = {};
    for (const f of fields) {
      const v = values[f.name];
      if (f.required && (v === undefined || v === "" || v === null)) {
        next[f.name] = `${f.label} is required`;
        continue;
      }
      const msg = f.validate?.(v, values);
      if (msg) next[f.name] = msg;
    }
    setErrors(next);
    if (Object.keys(next).some((k) => next[k])) return;

    setBusy(true);
    try {
      const cleaned: Record<string, any> = { ...values };
      fields.forEach((f) => {
        if (f.transform) cleaned[f.name] = f.transform(cleaned[f.name]);
        if (f.type === "number") cleaned[f.name] = Number(cleaned[f.name] ?? 0);
        if (typeof cleaned[f.name] === "string") cleaned[f.name] = cleaned[f.name].trim();
        if (cleaned[f.name] === "") cleaned[f.name] = null;
      });
      await onSubmit(cleaned);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };


  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{title}</DialogTitle>
        </DialogHeader>
        {autoKind && <ExpenseKindToggle value={expenseKind} onChange={(k) => {
          set("expense_kind", k);
          set("category", "");
          if (k === "personal") set("project_id", null);
        }} />}
        {header ? (
          <div>{typeof header === "function" ? header(values, set) : header}</div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          {fields.map((f) => (
            <div key={f.name} className={`min-w-0 ${f.full || f.type === "textarea" ? "sm:col-span-2" : ""}`}>
              <Label htmlFor={f.name} className="mb-1.5 block text-xs font-medium">
                {f.label}
                {f.required && <span className="text-destructive"> *</span>}
              </Label>
              {renderField?.(f, values, set) ?? (f.type === "textarea" ? (
                <Textarea
                  id={f.name}
                  value={values[f.name] ?? ""}
                  placeholder={f.placeholder}
                  onChange={(e) => set(f.name, e.target.value)}
                />
              ) : f.type === "select" ? (
                (() => {
                  const current = values[f.name] ?? "";
                  const known = (f.options ?? []).some((o) => o.value === current);
                  const isCustom =
                    !!f.allowCustom && (customMode[f.name] || (!!current && !known));
                  return (
                    <div className="space-y-2">
                      <div className="flex gap-2">
                      <Select
                        value={isCustom ? "__custom__" : current}
                        onValueChange={(v) => {
                          if (v === "__custom__") {
                            setCustomMode((p) => ({ ...p, [f.name]: true }));
                            if (known) set(f.name, "");
                          } else {
                            setCustomMode((p) => ({ ...p, [f.name]: false }));
                            set(f.name, v);
                          }
                        }}
                      >
                        <SelectTrigger id={f.name} className="flex-1">
                          <SelectValue placeholder={f.placeholder ?? "Select"} />
                        </SelectTrigger>
                        <SelectContent>
                          {(f.options ?? []).map((o) => (
                            <SelectItem key={o.value} value={o.value}>
                              {o.label}
                            </SelectItem>
                          ))}
                          {f.allowCustom && <SelectItem value="__custom__">Custom Role…</SelectItem>}
                        </SelectContent>
                      </Select>
                      {f.onAddOption && (
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          aria-label={f.addOptionTitle ?? `Add new ${f.label}`}
                          onClick={() => {
                            setAddName("");
                            setAddFor(f.name);
                          }}
                        >
                          <Plus className="h-4 w-4" />
                        </Button>
                      )}
                      </div>

                      {isCustom && (
                        <Input
                          autoFocus
                          placeholder="Type custom role"
                          value={current}
                          onChange={(e) => set(f.name, e.target.value)}
                        />
                      )}
                    </div>
                  );
                })()
              ) : (
                <Input
                  id={f.name}
                  type={f.type === "url" ? "url" : (f.type ?? "text")}
                  step={f.type === "number" ? "0.01" : undefined}
                  value={values[f.name] ?? ""}
                  placeholder={f.placeholder}
                  aria-invalid={!!errors[f.name]}
                  className={errors[f.name] ? "border-destructive" : undefined}
                  onChange={(e) => set(f.name, e.target.value)}
                />
              ))}
              {afterField?.(f, values, set)}
              {errors[f.name] ? (
                <p className="mt-1 text-xs text-destructive">{errors[f.name]}</p>
              ) : f.hint ? (
                <p className="mt-1 text-xs text-muted-foreground">{f.hint}</p>
              ) : null}
            </div>

          ))}
        </div>
        {extra ? (
          <div className="mt-2">{typeof extra === "function" ? extra(values, set) : extra}</div>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy}>
            {busy ? "Saving…" : submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>

      <Dialog open={!!addFor} onOpenChange={(v) => !v && setAddFor(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display text-lg">
              {addField?.addOptionTitle ?? "Add new option"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="mb-1.5 block text-xs font-medium">
                {addField?.addOptionLabel ?? "Name"}
                <span className="text-destructive"> *</span>
              </Label>
              <Input
                autoFocus
                placeholder={addField?.addOptionPlaceholder ?? "e.g. Drone Charges"}
                value={addName}
                onChange={(e) => setAddName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void submitAddOption();
                  }
                }}
              />
            </div>
            {(addField?.addOptionFields ?? []).map((ef) => (
              <div key={ef.name}>
                <Label className="mb-1.5 block text-xs font-medium">{ef.label}</Label>
                <Input
                  type={ef.type ?? "text"}
                  placeholder={ef.placeholder}
                  value={addExtra[ef.name] ?? ""}
                  onChange={(e) => setAddExtra((p) => ({ ...p, [ef.name]: e.target.value }))}
                />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddFor(null)}>
              Cancel
            </Button>
            <Button
              disabled={!addName.trim() || addBusy}
              onClick={() => void submitAddOption()}
            >
              {addBusy ? "Saving…" : (addField?.addOptionSubmitLabel ?? "Add")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </Dialog>
  );
}

