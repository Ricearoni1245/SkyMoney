import React from "react";

type BaseProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange"
> & {
  className?: string;
};

type StringProps = BaseProps & {
  value: string;
  onValue: (v: string) => void;
  valueCents?: never;
  onChange?: never;
};

type CentsProps = BaseProps & {
  valueCents: number;
  onChange: (cents: number) => void;
  value?: never;
  onValue?: never;
};

type Props = StringProps | CentsProps;

export default function CurrencyInput({
  className,
  placeholder = "0.00",
  ...rest
}: Props) {
  const mergedClass = ["input", className].filter(Boolean).join(" ");
  const formatString = (raw: string) => {
    const cleanedRaw = raw.replace(/,/g, ".").replace(/[^0-9.]/g, "");
    const parts = cleanedRaw.split(".");
    return parts.length === 1
      ? parts[0]
      : `${parts[0]}.${parts.slice(1).join("").slice(0, 2)}`;
  };

  if ("valueCents" in rest) {
    const { valueCents, onChange, ...inputProps } = rest as CentsProps;
    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const formatted = formatString(e.target.value);
      const parsed = Number.parseFloat(formatted || "0");
      onChange(Number.isFinite(parsed) ? Math.round(parsed * 100) : 0);
    };
    const displayValue = (valueCents ?? 0) / 100;
    const value = Number.isFinite(displayValue) ? displayValue.toString() : "";
    return (
      <input
        {...inputProps}
        className={mergedClass}
        inputMode="decimal"
        placeholder={placeholder}
        value={value}
        onChange={handleChange}
      />
    );
  }

  const { value, onValue, ...inputProps } = rest as StringProps;
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onValue(formatString(e.target.value));
  };
  return (
    <input
      {...inputProps}
      className={mergedClass}
      inputMode="decimal"
      placeholder={placeholder}
      value={value}
      onChange={handleChange}
    />
  );
}
