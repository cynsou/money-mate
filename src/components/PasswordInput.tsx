import { useState, type InputHTMLAttributes } from "react";
import { Check, Circle, Eye, EyeOff } from "lucide-react";
import { PASSWORD_MIN_LENGTH, passwordChecks, passwordStrength } from "../lib/password";

interface PasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: string;
  showPolicy?: boolean;
}

export function PasswordInput({ label, showPolicy = false, className = "", value, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const password = String(value ?? "");

  return (
    <div className="space-y-3">
      <div className="relative">
        <input
          {...props}
          value={value}
          type={visible ? "text" : "password"}
          aria-label={label}
          className={`${className} pr-12`}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          aria-pressed={visible}
          className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {visible ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
        </button>
      </div>
      {showPolicy && <PasswordPolicy password={password} />}
    </div>
  );
}

function PasswordPolicy({ password }: { password: string }) {
  const checks = passwordChecks(password);
  const strength = passwordStrength(password);
  const rules = [
    { met: checks.length, label: `At least ${PASSWORD_MIN_LENGTH} characters` },
    { met: checks.uppercase, label: "One uppercase letter" },
    { met: checks.lowercase, label: "One lowercase letter" },
    { met: checks.number, label: "One number" },
  ];
  const barColor = strength.score <= 1 ? "bg-destructive" : strength.score === 2 ? "bg-warning" : "bg-primary";

  return (
    <div className="rounded-xl bg-muted p-3 text-sm" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <span className="text-muted-foreground">Password strength</span>
        <span className="font-semibold">{password ? strength.label : "Not set"}</span>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1" aria-hidden="true">
        {[1, 2, 3, 4].map((segment) => (
          <span key={segment} className={`h-1.5 rounded-full ${password && segment <= strength.score ? barColor : "bg-border"}`} />
        ))}
      </div>
      <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
        {rules.map((rule) => (
          <li key={rule.label} className={`flex items-center gap-1.5 ${rule.met ? "text-primary" : "text-muted-foreground"}`}>
            {rule.met ? <Check className="size-4 shrink-0" /> : <Circle className="size-3 shrink-0" />}
            {rule.label}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">Add a symbol and use 12+ characters for an even stronger password.</p>
    </div>
  );
}
