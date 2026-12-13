import { createRoot } from "react-dom/client";
import { getUser, getSettings, handleAuthCallback } from "@netlify/identity";
import { Gate, goBack, type Mode } from "./Gate";
import SportsApp from "../nguon-goc/app/sports-app";
import { paths, type Page } from "../nguon-goc/app/ui/context";
import "../nguon-goc/app/globals.css";
import "../nguon-goc/app/albums.css";
import "../nguon-goc/app/portrait.css";
import "../nguon-goc/app/packs.css";
import "../nguon-goc/app/binder.css";
import "../nguon-goc/app/field.css";
import "../nguon-goc/app/premier.css";
import "../nguon-goc/app/nba.css";
import "../nguon-goc/app/card-shop.css";
import "../nguon-goc/app/stand.css";
import "../nguon-goc/app/fan.css";
import "./member.css";

const root = createRoot(document.getElementById("root")!);
const current = location.pathname.replace(/\/+$/, "") || "/";
function showApp() {
  const page = Object.entries(paths).find(([, v]) => v === current)?.[0] as
    | Page
    | undefined;
  root.render(
    <SportsApp initial={page || "home"} initialSearch={location.search} />,
  );
}
async function boot() {
  function gate(initial: Mode, options = {}) {
    root.render(<Gate initial={initial} {...options} />);
  }
  try {
    if (
      location.hash &&
      /(?:confirmation|invite|recovery|email_change)_token=/.test(location.hash)
    ) {
      const result = await handleAuthCallback().catch(() => null);
      history.replaceState(null, "", location.pathname + location.search);
      if (!result) {
        gate("login", {
          message:
            "Liên kết hết hạn hoặc không hợp lệ. Hãy yêu cầu liên kết mới.",
        });
        return;
      }
      if (result.type === "recovery") {
        gate("reset");
        return;
      }
      if (result.type === "invite") {
        gate("invite", { token: result.token });
        return;
      }
    }
    // Synchronize Netlify Identity cookies before fetching game data.
    await getUser();
    const response = await fetch("/api/session", { cache: "no-store" });
    if (!response.ok) throw Error("session");
    const status = (await response.json()) as {
      signed: boolean;
    };
    if (current === "/dang-xuat") {
      if (status.signed) gate("leave");
      else location.replace("/");
      return;
    }
    if (current === "/dang-nhap") {
      if (status.signed) {
        goBack();
        return;
      }
      await getSettings();
      gate("login");
      return;
    }
    showApp();
  } catch {
    gate("setup");
  }
}
void boot();
