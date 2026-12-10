"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverFooter, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { connectModelParameterLimits, connectModelParametersSchema, defaultConnectModelParameters, type ConnectModelParameters } from "@/lib/api/connect-resources";
import { useIcon } from "@/lib/icon-context";

const fields = [
  { name: "temperature", label: "温度" },
  { name: "top_p", label: "Top P" },
  { name: "max_tokens", label: "最大输出 Token" },
] as const;

function toDraft(parameters: ConnectModelParameters) {
  return {
    temperature: String(parameters.temperature),
    top_p: String(parameters.top_p),
    max_tokens: String(parameters.max_tokens),
  };
}

export function ConnectModelParameterMenu({ value, onChange, disabled }: {
  value: ConnectModelParameters;
  onChange: (value: ConnectModelParameters) => void;
  disabled?: boolean;
}) {
  const Settings = useIcon("settings");
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => toDraft(value));

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = connectModelParametersSchema.safeParse({
      temperature: Number(draft.temperature),
      top_p: Number(draft.top_p),
      max_tokens: Number(draft.max_tokens),
    });
    if (disabled || !parsed.success) return;
    onChange(parsed.data);
    setOpen(false);
  }

  return <div className="flex max-w-full items-center gap-2">
    <output aria-label="当前模型参数" className="flex min-w-0 flex-wrap justify-end gap-x-3 gap-y-0.5 text-label text-fg-muted tabular-nums">
      <span className="whitespace-nowrap">温度 {value.temperature}</span>
      <span className="whitespace-nowrap">Top P {value.top_p}</span>
      <span className="whitespace-nowrap">Max Tokens {value.max_tokens}</span>
    </output>
    <Popover open={open} onOpenChange={(next) => {
      if (next) setDraft(toDraft(value));
      setOpen(next);
    }}>
      <PopoverTrigger render={<Button type="button" size="sm" variant="tertiary" iconOnly className="shrink-0" aria-label="模型参数" title="模型参数" disabled={disabled} />}>
        <Settings aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 max-w-[calc(100vw-1.5rem)]">
        <form className="flex flex-col gap-3" onSubmit={apply}>
          <PopoverTitle>模型参数</PopoverTitle>
          {fields.map(({ name, label }) => <Field key={name}>
            <FieldLabel>{label}</FieldLabel>
            <Input type="number" size="sm" required {...connectModelParameterLimits[name]} value={draft[name]}
              onChange={(event) => setDraft((current) => ({ ...current, [name]: event.target.value }))} />
          </Field>)}
          <PopoverFooter className="mt-1 justify-between">
            <Button type="button" size="sm" variant="tertiary" onClick={() => setDraft(toDraft(defaultConnectModelParameters))}>恢复默认</Button>
            <Button type="submit" size="sm" disabled={disabled}>应用</Button>
          </PopoverFooter>
        </form>
      </PopoverContent>
    </Popover>
  </div>;
}
