import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { Masthead, Colophon } from "@/components/Chrome";
import { ConsentModelChoice } from "@/components/ConsentModelChoice";
import { currentUser } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { normalizeUserCode } from "@/lib/crypto";
import {
  connectedProviders,
  eligibleModels,
  loadPreferences,
  resolveModelChoice,
} from "@/lib/models";
import { storedRequirements } from "@/lib/capabilities";
import { ConsentRequirements } from "@/components/ConsentRequirements";
import { requirementStateFor } from "@/lib/consent";
import { getClient } from "@/lib/oauth/clients";
import { pickerProvidersFor, providerLabel } from "@/lib/providers";
import {
  approveDevice,
  denyDevice,
  submitUserCode,
} from "@/app/device/verify/actions";

export const metadata: Metadata = { title: "Connect a device" };

type Params = Record<string, string | string[] | undefined>;

const OUTCOMES: Record<string, { title: string; body: string }> = {
  approved: {
    title: "Connected",
    body: "Your tool has what it needs. You can close this page and go back to your terminal.",
  },
  denied: {
    title: "Declined",
    body: "Nothing was granted. The tool waiting on that code will stop asking.",
  },
  unavailable: {
    title: "That code is no longer waiting",
    body: "Codes last ten minutes and can only be used once. Start the sign in again in your terminal to get a fresh one.",
  },
  malformed: {
    title: "That code did not look right",
    body: "Codes are eight characters, in the shape ABCD-EFGH. Have another go.",
  },
};

export default async function DeviceVerifyPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const params = await searchParams;
  const status = typeof params.status === "string" ? params.status : "";
  const rawCode = typeof params.user_code === "string" ? params.user_code : "";
  const userCode = rawCode ? normalizeUserCode(rawCode) : "";

  if (status && OUTCOMES[status]) {
    return <Outcome {...OUTCOMES[status]} />;
  }

  const user = await currentUser();
  if (!user) {
    const next = userCode
      ? `/device/verify?user_code=${encodeURIComponent(userCode)}`
      : "/device/verify";
    redirect(`/login?next=${encodeURIComponent(next)}`);
  }

  if (!userCode) return <EnterCode />;

  const { data } = await adminClient()
    .from("device_codes")
    .select("id, status, expires_at, scopes, oauth_clients!inner(id, name, homepage_url)")
    .eq("user_code", userCode)
    .maybeSingle();

  const row = data as
    | {
        id: string;
        status: string;
        expires_at: string;
        scopes: string[];
        oauth_clients: { id: string; name: string; homepage_url: string | null };
      }
    | null;

  const usable =
    row && row.status === "pending" && new Date(row.expires_at) > new Date();

  if (!usable) return <Outcome {...OUTCOMES.unavailable} />;

  const client = row.oauth_clients;

  // The join above names only the columns the page prints. Requirements come
  // from the client row itself, read with the same select("*") the rest of the
  // OAuth code uses, so a database where the requires column does not exist yet
  // yields undefined rather than failing the query.
  const requires = storedRequirements((await getClient(client.id))?.requires);

  const [{ global, perClient }, connected, choice, eligible] = await Promise.all([
    loadPreferences(user.id),
    connectedProviders(user.id),
    requires
      ? resolveModelChoice({ userId: user.id, clientId: client.id, requires })
      : Promise.resolve(null),
    requires ? eligibleModels(user.id, requires) : Promise.resolve([]),
  ]);

  const override = perClient.find((pref) => pref.client_id === client.id) ?? null;
  const pickerProviders = pickerProvidersFor(connected.map((row) => row.provider));
  const globalProvider = global?.provider ?? connected[0]?.provider ?? null;

  const requirementState = requirementStateFor({ requires, choice, eligible });
  const connectedNames = connected.map((row) => providerLabel(row.provider)).join(", ");

  return (
    <Frame>
      <p className="label">Connect a device</p>
      <h1 style={{ fontSize: "clamp(1.8rem, 4vw, 2.4rem)" }}>{client.name}</h1>
      <p className="lede">
        A tool on your machine is asking to make AI calls through your Frontier
        account. Approve it only if you started this yourself.
      </p>

      <hr className="horizon" />

      <div>
        <p className="label" style={{ marginBottom: "0.3rem" }}>
          Code
        </p>
        <p className="mono" style={{ margin: 0, fontSize: "1.05rem", letterSpacing: "0.12em" }}>
          {userCode}
        </p>
      </div>

      <form className="stack">
        <input type="hidden" name="user_code" value={userCode} />

        {requires && requirementState !== "none" ? (
          <ConsentRequirements
            state={requirementState}
            appName={client.name}
            requires={requires}
            choice={choice}
            eligible={eligible}
            connectedCount={connected.length}
            connectedNames={connectedNames}
            idPrefix="device-eligible"
            hasOverride={Boolean(override)}
          />
        ) : null}

        {requirementState === "none" ? (
          <div className="panel">
            {pickerProviders.length > 0 ? (
              <ConsentModelChoice
                idPrefix="device"
                appName={client.name}
                providers={pickerProviders}
                globalProvider={globalProvider}
                globalModel={global?.model ?? null}
                globalLabel={global ? providerLabel(global.provider) : null}
                overrideProvider={override?.provider ?? null}
                overrideModel={override?.model ?? null}
                overrideAllowsHint={override?.allow_model_hint === true}
                hasOverride={Boolean(override)}
              />
            ) : (
              <>
                <p className="label" style={{ marginBottom: "0.35rem" }}>
                  Model it will use
                </p>
                <p className="fine" style={{ margin: 0 }}>
                  You have not connected a provider key yet, so there is nothing to
                  choose between. Approving now is fine, but calls will fail until you
                  connect one.
                </p>
              </>
            )}
          </div>
        ) : null}

        <div className="row" style={{ paddingTop: "0.5rem" }}>
          {requirementState === "blocked" ? null : (
            <button className="btn" formAction={approveDevice}>
              Approve
            </button>
          )}
          <button className="btn btn-quiet" formAction={denyDevice}>
            {requirementState === "blocked" ? "Go back" : "Not now"}
          </button>
        </div>
      </form>

      {requirementState === "qualifies" || requirementState === "blocked" ? (
        <p className="fine">
          Signed in as {user.email}. You can revoke this tool on its own from your{" "}
          <Link href="/dashboard">dashboard</Link> whenever you want.
        </p>
      ) : (
        <p className="fine">
          Signed in as {user.email}. Your answer above becomes this tool&apos;s own
          setting, and you can revoke or change it on its own from your{" "}
          <Link href="/dashboard">dashboard</Link> whenever you want.
        </p>
      )}
    </Frame>
  );
}

function EnterCode() {
  return (
    <Frame>
      <p className="label">Connect a device</p>
      <h1 style={{ fontSize: "clamp(1.8rem, 4vw, 2.4rem)" }}>Enter your code</h1>
      <p className="lede">
        Your terminal printed an eight character code. Type it here to see what is
        asking.
      </p>

      <form action={submitUserCode} className="stack-tight" style={{ paddingTop: "0.5rem" }}>
        <label className="field">
          <span className="label">Code</span>
          <input
            type="text"
            name="user_code"
            required
            autoFocus
            autoComplete="off"
            spellCheck={false}
            placeholder="ABCD-EFGH"
            maxLength={12}
            style={{
              fontFamily: "var(--mono)",
              fontSize: "1.15rem",
              letterSpacing: "0.18em",
              textTransform: "uppercase",
            }}
          />
        </label>
        <div style={{ paddingTop: "0.6rem" }}>
          <button className="btn" type="submit">
            Continue
          </button>
        </div>
      </form>
    </Frame>
  );
}

function Outcome({ title, body }: { title: string; body: string }) {
  return (
    <Frame>
      <p className="label">Connect a device</p>
      <h1 style={{ fontSize: "clamp(1.8rem, 4vw, 2.4rem)" }}>{title}</h1>
      <p className="lede">{body}</p>
      <div className="row" style={{ paddingTop: "0.5rem" }}>
        <Link className="btn btn-quiet" href="/dashboard">
          Your dashboard
        </Link>
        <Link className="btn btn-quiet" href="/device/verify">
          Enter another code
        </Link>
      </div>
    </Frame>
  );
}

async function Frame({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  return (
    <>
      <div className="shell">
        <Masthead signedIn={Boolean(user)} />
      </div>
      <main className="shell" style={{ padding: "3.5rem 0 0" }}>
        <div className="measure stack rise" style={{ maxWidth: "30rem" }}>
          {children}
        </div>
      </main>
      <div className="shell">
        <Colophon />
      </div>
    </>
  );
}
