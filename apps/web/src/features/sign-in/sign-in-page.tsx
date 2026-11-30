import { useHydrated } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { type ReactNode, useRef } from "react";
import { notifySessionChange } from "@/shared/lib/session-change";
import { CodeSignIn } from "@/shared/ui/code-sign-in";
import { Button } from "@/shared/ui/shadcn/button";
import { Spinner } from "@/shared/ui/shadcn/spinner";
import { signInAsDemo } from "./demo-sign-in";
import { authClient } from "./auth-client";
import { safeReturnPath } from "./return-path";
import { SignInLayout } from "./sign-in-layout";

async function requestMemberCode(email: string) {
  const { error } = await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" });

  if (error) {
    throw new Error(
      error.status === 429
        ? "Muitas tentativas. Aguarde um momento antes de pedir outro código."
        : "Não foi possível enviar o código. Tente novamente.",
    );
  }
}

async function verifyMemberCode(email: string, otp: string) {
  try {
    const { error } = await authClient.signIn.emailOtp({ email, otp });

    if (!error) return undefined;

    return error.status === 429
      ? "Muitas tentativas. Aguarde antes de tentar novamente."
      : "Código inválido ou expirado. Confira ou solicite outro.";
  } catch {
    return "Não foi possível entrar. Tente novamente.";
  }
}

function DemoSignIn({ auto, onSignedIn }: { auto: boolean; onSignedIn: () => void }) {
  const hydrated = useHydrated();
  const started = useRef(false);

  const demo = useMutation({
    mutationFn: () => signInAsDemo({ request: requestMemberCode, verify: verifyMemberCode }),
    onSuccess: (failure) => {
      if (failure === undefined) onSignedIn();
    },
  });

  const { mutate } = demo;

  return (
    <div className="grid gap-2">
      <Button
        type="button"
        variant="outline"
        className="h-12 motion-reduce:transition-none"
        disabled={!hydrated || demo.isPending}
        onClick={() => mutate()}
        ref={(node) => {
          if (!node || !auto || started.current) return;

          started.current = true;
          mutate();
        }}
      >
        {demo.isPending ? <Spinner aria-hidden="true" /> : null}
        Testar com a conta demo
      </Button>
      {demo.data ? (
        <p role="alert" className="text-sm text-destructive">
          {demo.data}
        </p>
      ) : null}
    </div>
  );
}

export function SignInPage({
  returnPath,
  revoked,
  invalidLink,
  demo = false,
  employeeLink,
}: {
  returnPath?: string;
  revoked: boolean;
  invalidLink: boolean;
  demo?: boolean;
  employeeLink?: ReactNode;
}) {
  const signedIn = () => {
    notifySessionChange();
    window.location.assign(safeReturnPath(returnPath));
  };

  return (
    <SignInLayout
      title="Entrar no portal"
      description="Informe seu e-mail cadastrado para receber um código de acesso."
      secondaryLink={employeeLink}
    >
      <CodeSignIn
        idPrefix="member"
        notice={
          revoked
            ? "Seu acesso foi removido. Fale com a pessoa responsável pelo portal."
            : invalidLink
              ? "Este link é inválido ou expirou. Peça um código para entrar."
              : undefined
        }
        requestCode={requestMemberCode}
        verifyCode={verifyMemberCode}
        onSignedIn={signedIn}
      />
      <DemoSignIn auto={demo} onSignedIn={signedIn} />
    </SignInLayout>
  );
}
