export type ContactDraft = { name: string; email: string; company: string; message: string };

export type ContactField = keyof ContactDraft;

export const emptyContact: ContactDraft = { name: "", email: "", company: "", message: "" };

export const messageLimits = { min: 20, max: 2_000 };

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function contactProblems(draft: ContactDraft) {
  const problems: Partial<Record<ContactField, string>> = {};
  const name = draft.name.trim();
  const message = draft.message.trim();

  if (name.length < 2) problems.name = "Informe seu nome.";
  else if (name.length > 120) problems.name = "Use até 120 caracteres.";

  if (!emailPattern.test(draft.email.trim())) problems.email = "Informe um e-mail válido.";

  if (draft.company.trim().length > 120) problems.company = "Use até 120 caracteres.";

  if (message.length < messageLimits.min) {
    problems.message = `Escreva pelo menos ${messageLimits.min} caracteres.`;
  } else if (message.length > messageLimits.max) {
    problems.message = "Use até 2.000 caracteres.";
  }

  return problems;
}

export type ContactBody = {
  name: string;
  email: string;
  message: string;
  company?: string;
  captcha?: string;
};

export function contactBody(draft: ContactDraft, captcha: string | null) {
  const body: ContactBody = {
    name: draft.name.trim(),
    email: draft.email.trim(),
    message: draft.message.trim(),
  };

  const company = draft.company.trim();

  if (company) body.company = company;

  if (captcha) body.captcha = captcha;

  return body;
}

const failures = new Map([
  [403, "Não conseguimos confirmar que você não é um robô. Tente de novo."],
  [404, "Esta pessoa saiu da busca de candidatos."],
  [429, "Limite de mensagens de hoje atingido. Tente de novo amanhã."],
  [503, "Contato indisponível no momento. Tente mais tarde."],
]);

export function contactFailure(status: number) {
  return failures.get(status) ?? "Não foi possível enviar o link de confirmação. Tente de novo.";
}

const confirmFailures = new Map([
  [404, "Este link expirou ou já foi usado. Escreva de novo pela busca de candidatos."],
  [429, "Esta pessoa já recebeu o máximo de mensagens de hoje. Tente de novo amanhã."],
]);

export function confirmFailure(status: number) {
  return confirmFailures.get(status) ?? "Não foi possível enviar a mensagem. Tente de novo.";
}

export function firstName(name: string) {
  return name.trim().split(/\s+/, 1).join("");
}
