import { useState, type FormEvent } from "react";
import {
  getUser,
  login,
  signup,
  requestPasswordRecovery,
  acceptInvite,
  logout,
  updateUser,
} from "@netlify/identity";
import { ShieldCheck, Mail, Eye, EyeOff } from "lucide-react";
import { paths } from "../nguon-goc/app/ui/context";
export function goBack() {
  const to = new URLSearchParams(location.search).get("return_to") || "/";
  try {
    const url = new URL(to, location.origin);
    if (
      url.origin === location.origin &&
      Object.values(paths).some((v) => v === url.pathname)
    ) {
      location.replace(url.pathname + url.search);
      return;
    }
  } catch {}
  location.replace("/");
}
const titles = {
  login: "Đăng nhập",
  signup: "Tạo tài khoản",
  recover: "Quên mật khẩu",
  reset: "Đặt mật khẩu mới",
  invite: "Nhận lời mời",
  leave: "Đăng xuất",
  setup: "Chưa thể kết nối",
  sent: "Kiểm tra email",
} as const;
export type Mode = keyof typeof titles;
const copy: Record<Mode, string> = {
  login: "Đăng nhập bằng email để mở album trên mọi thiết bị.",
  signup: "Đăng ký bằng email để tạo album cá nhân và nhận quà chào mừng.",
  recover: "Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu.",
  reset: "Nhập mật khẩu mới cho tài khoản Cảm. của bạn.",
  invite: "Đặt mật khẩu để hoàn tất đăng ký.",
  leave: "Thẻ và Fan Room vẫn được lưu trong tài khoản của bạn.",
  setup:
    "Chưa mở được dữ liệu hoặc dịch vụ đăng nhập. Thử tải lại trang. Nếu vẫn gặp lỗi, hãy báo quản trị viên kiểm tra Identity và cấu hình máy chủ.",
  sent: "Mở liên kết trong email để tiếp tục. Nếu chưa thấy thư, hãy kiểm tra cả thư rác.",
};
const actions: Partial<Record<Mode, string>> = {
  recover: "Gửi email",
  reset: "Lưu mật khẩu",
  invite: "Hoàn tất",
  setup: "Tải lại",
  sent: "Về đăng nhập",
};
export function Gate({
  initial,
  token = "",
  message = "",
}: {
  initial: Mode;
  token?: string;
  message?: string;
}) {
  const [mode, setMode] = useState(initial),
    [err, setErr] = useState(message),
    [busy, lock] = useState(false),
    [see, view] = useState(false);
  const email = ["login", "signup", "recover"].includes(mode);
  const pass = ["login", "signup", "reset", "invite"].includes(mode);
  function jump(m: Mode) {
    setMode(m);
    setErr("");
    view(false);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    lock(true);
    setErr("");
    const form = new FormData(event.currentTarget);
    const addr = String(form.get("email") || "").trim(),
      pw = String(form.get("password") || "");
    try {
      if (mode === "setup") {
        location.reload();
        return;
      }
      if (mode === "sent") {
        location.replace("/dang-nhap");
        return;
      }
      if (mode === "leave") {
        await logout();
        location.replace("/");
        return;
      }
      if (mode === "recover") {
        await requestPasswordRecovery(addr);
        jump("sent");
        return;
      }
      if (mode === "reset") await updateUser({ password: pw });
      if (mode === "invite") await acceptInvite(token, pw);
      if (mode === "login") await login(addr, pw);
      if (mode === "signup") {
        const user = await signup(addr, pw);
        if (!user.confirmedAt) {
          jump("sent");
          return;
        }
        if (!(await getUser())) await login(addr, pw);
      }
      location.reload();
    } catch {
      if (mode === "recover") jump("sent");
      else
        setErr(
          mode === "login"
            ? "Chưa đăng nhập được. Kiểm tra email, mật khẩu và thư xác nhận."
            : mode === "signup"
              ? "Không thể đăng ký. Kiểm tra email và mật khẩu hoặc thử đăng nhập."
              : "Thao tác chưa hoàn tất. Kiểm tra kết nối và thử lại.",
        );
    } finally {
      lock(false);
    }
  }
  return (
    <main className="cam-entry">
      <section className="cam-identity">
        <aside>
          <a className="brand" href="/" aria-label="Cảm. Trang chủ">
            Cảm<span>.</span>
          </a>
          <div>
            <b>FAN ROOM &nbsp; / &nbsp; 1.5</b>
            <h2>
              Phòng của bạn.
              <br />
              Màu áo của bạn.
            </h2>
          </div>
        </aside>
        <div className="cam-auth">
          {email ? <Mail size={30} /> : <ShieldCheck size={30} />}
          <h1>{titles[mode]}</h1>
          <p>{copy[mode]}</p>
          <form key={mode} onSubmit={submit}>
            {email && (
              <label>
                Email
                <input
                  type="email"
                  name="email"
                  placeholder="ten@example.com"
                  required
                  autoComplete="email"
                  maxLength={254}
                />
              </label>
            )}
            {pass && (
              <label>
                Mật khẩu
                <span className="cam-pw">
                  <input
                    type={see ? "text" : "password"}
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    minLength={mode === "login" ? 1 : 10}
                    maxLength={128}
                    required
                    name="password"
                    placeholder={
                      mode === "login" ? "Mật khẩu của bạn" : "Ít nhất 10 ký tự"
                    }
                  />
                  <button
                    type="button"
                    aria-label={see ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                    onClick={() => view((v) => !v)}
                  >
                    {see ? <EyeOff size={19} /> : <Eye size={19} />}
                  </button>
                </span>
              </label>
            )}
            {err && (
              <p className="cam-warn" role="alert">
                {err}
              </p>
            )}
            <button className="btn primary" disabled={busy}>
              {busy ? "Đang xử lý…" : actions[mode] || titles[mode]}
            </button>
          </form>
          <div className="cam-more">
            {mode === "login" && (
              <>
                <button onClick={() => jump("signup")}>Đăng ký email</button>
                <button onClick={() => jump("recover")}>Quên mật khẩu?</button>
              </>
            )}
            {(mode === "signup" || mode === "recover") && (
              <button onClick={() => jump("login")}>
                Đã có tài khoản? Đăng nhập
              </button>
            )}
          </div>
          <a href="/">
            {mode === "leave" ? "Hủy và về trang chủ" : "Trang chủ"}
          </a>
        </div>
      </section>
    </main>
  );
}
