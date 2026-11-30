import { demoMemberEmail, demoSignInCode } from "@offboard/access";

type CodeClient = {
  request(email: string): Promise<void>;
  verify(email: string, otp: string): Promise<string | undefined>;
};

async function attempt(client: CodeClient, email: string) {
  try {
    await client.request(email);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }

  return client.verify(email, demoSignInCode);
}

export async function signInAsDemo(client: CodeClient, email = demoMemberEmail) {
  const first = await attempt(client, email);

  return first === undefined ? undefined : attempt(client, email);
}
