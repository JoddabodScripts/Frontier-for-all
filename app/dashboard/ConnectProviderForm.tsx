"use client";

import { useState } from "react";
import { connectProviderKey } from "@/app/dashboard/actions";

export type ConnectableProvider = {
  id: string;
  label: string;
  keyHelpText: string;
  keyHelpUrl: string;
  freeTierNote: string;
};

/**
 * Adding a provider is a button, not a form sitting open on the page.
 *
 * Most of the time there is nothing to add, and a permanently visible key field
 * makes the dashboard look like a setup wizard. Press the button and one form
 * appears, with a dropdown for which provider.
 */
export function ConnectProviderForm({
  providers,
}: {
  providers: ConnectableProvider[];
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(providers[0]?.id ?? "");

  const active = providers.find((item) => item.id === selected) ?? providers[0];
  if (!active) return null;

  if (!open) {
    return (
      <button
        className="btn btn-quiet"
        type="button"
        onClick={() => setOpen(true)}
        style={{ marginTop: "1.75rem" }}
      >
        Add a provider
      </button>
    );
  }

  return (
    <form
      action={connectProviderKey}
      className="panel stack-tight rise"
      style={{ maxWidth: "38rem", marginTop: "1.75rem" }}
    >
      <div className="spread" style={{ alignItems: "center" }}>
        <p className="label" style={{ margin: 0 }}>
          Add a provider
        </p>
        <button className="btn-plain" type="button" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>

      <label className="field" style={{ paddingTop: "0.75rem" }}>
        <span className="label">Provider</span>
        <select
          name="provider"
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
          autoFocus
        >
          {providers.map((provider) => (
            <option key={provider.id} value={provider.id}>
              {provider.label}
            </option>
          ))}
        </select>
      </label>

      <p className="fine" style={{ margin: "0.2rem 0 0" }}>
        {active.keyHelpText}{" "}
        <a href={active.keyHelpUrl} target="_blank" rel="noreferrer noopener">
          Get a {active.label} key
        </a>
      </p>
      <p className="fine" style={{ margin: "0 0 0.6rem" }}>
        {active.freeTierNote}
      </p>

      <label className="field">
        <span className="label">API key</span>
        <input
          type="password"
          name="api_key"
          required
          autoComplete="off"
          spellCheck={false}
          placeholder="paste it once, and never again"
        />
      </label>

      <label className="field">
        <span className="label">Label, if you want one</span>
        <input type="text" name="label" placeholder="personal" autoComplete="off" />
      </label>

      <div style={{ paddingTop: "0.7rem" }}>
        <button className="btn" type="submit">
          Connect {active.label}
        </button>
      </div>
    </form>
  );
}
