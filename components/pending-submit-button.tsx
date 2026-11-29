"use client";

import { type ButtonHTMLAttributes, type ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { useFormStatus } from "react-dom";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  pendingLabel: string;
};

function PendingButton({ children, pendingLabel, disabled, type = "submit", ...props }: Props) {
  const { pending } = useFormStatus();
  return (
    <button {...props} type={type} disabled={disabled || pending} aria-busy={pending || undefined}>
      {pending && <LoaderCircle className="spin" size={15} aria-hidden="true" />}
      {pending ? pendingLabel : children}
    </button>
  );
}

export function PendingSubmitButton(props: Props) {
  return <PendingButton {...props} />;
}
