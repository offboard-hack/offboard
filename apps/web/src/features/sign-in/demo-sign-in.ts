import { demoMemberEmail, demoSignInCode } from "@offboard/access";

type CodeClient = {
  request(email: string): Promise<void>;
  verify(email: string, otp: string): Promise<string | undefined>;
};

async function attempt(client: CodeClient) {
  try {
    await client.request(demoMemberEmail);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }

  return client.verify(demoMemberEmail, demoSignInCode);
}

export async function signInAsDemo(client: CodeClient) {
  const first = await attempt(client);

  return first === undefined ? undefined : attempt(client);
}
