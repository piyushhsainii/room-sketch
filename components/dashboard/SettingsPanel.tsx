// PATH: components/settings/SettingsPanel.tsx
"use client";

import { paymentGateEnabled } from "@/lib/payment-gate";

import { dashboardTheme as CLAY } from "@/components/dashboard/dashboard-theme";

import { PLAN_ORDER, PLANS } from "@/lib/plan";
import { usePlan } from "@/lib/hooks/usePlan";
import { useState } from "react";
import type { Preferences } from "@/lib/account-preferences";

function EditIcon() {
    return (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
        </svg>
    );
}

function ArrowUpIcon() {
    return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 19V5M5 12l7-7 7 7" />
        </svg>
    );
}

function CheckIcon() {
    return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={CLAY.successText} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6L9 17l-5-5" />
        </svg>
    );
}

function SegmentedControl<T extends string>({
    options, value, onChange,
}: {
    options: { value: T; label: string; icon?: React.ReactNode }[];
    value: T;
    onChange: (v: T) => void;
}) {
    return (
        <div style={{
            display: "inline-flex", border: `1px solid ${CLAY.border}`, borderRadius: 999, padding: 4,
            background: CLAY.surface,
            boxShadow: "none",
            gap: 2,
        }}>
            {options.map((opt) => {
                const active = opt.value === value;
                return (
                    <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChange(opt.value)}
                        style={{
                            display: "flex", alignItems: "center", gap: 6,
                            padding: "8px 14px", borderRadius: 12, border: `1px solid ${CLAY.border}`,
                            background: active ? CLAY.surfaceChip : "transparent",
                            color: active ? CLAY.accentText : CLAY.textMuted,
                            fontSize: 12.5, fontWeight: active ? 500 : 400, fontFamily: CLAY.font,
                            cursor: "pointer", whiteSpace: "nowrap",
                            boxShadow: "none",
                            transition: "background 160ms ease, box-shadow 160ms ease, color 160ms ease",
                        }}
                    >
                        {opt.icon}
                        {opt.label}
                    </button>
                );
            })}
        </div>
    );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
    return (
        <label style={{ display: "block", fontSize: 10.5, fontWeight: 500, letterSpacing: "0.06em", textTransform: "uppercase", color: CLAY.textPlaceholder, marginBottom: 8, fontFamily: CLAY.font }}>
            {children}
        </label>
    );
}

function ClayButton({
    children, onClick, disabled, variant = "secondary", fullWidth,
}: {
    children: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
    variant?: "primary" | "secondary" | "danger";
    fullWidth?: boolean;
}) {
    const [hovered, setHovered] = useState(false);
    const color = variant === "danger" ? CLAY.dangerText : variant === "primary" ? CLAY.textPrimary : CLAY.textMuted;
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            style={{
                width: fullWidth ? "100%" : undefined,
                height: 40, padding: "0 20px", borderRadius: 12, border: `1px solid ${CLAY.border}`,
                background: variant === "danger" ? CLAY.dangerSoft : CLAY.surface,
                color, fontSize: 13, fontWeight: 500, fontFamily: CLAY.font,
                cursor: disabled ? "default" : "pointer",
                opacity: disabled ? 0.55 : 1,
                display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                boxShadow: "none",
                transition: "box-shadow 180ms ease, opacity 180ms ease",
            }}
        >
            {children}
        </button>
    );
}

export default function SettingsPanel({
    preferences,
    userEmail,
    avatarUrl,
    onNavigate,
    onSave,
}: {
    preferences: Preferences;
    userEmail: string;
    avatarUrl?: string;
    onNavigate?: (feature: "3d_viewer" | "collections" | "settings") => void;
    onSave: (values: Preferences) => Promise<void>;
}) {
    const { plan, loading: planLoading, cancelSubscription, canceling, cancelError } = usePlan();

    const [fullName, setFullName] = useState(preferences.fullName);
    const [unit, setUnit] = useState(preferences.unit);
    const [result, setResult] = useState<"saved" | "failed" | null>(null);
    const [saving, setSaving] = useState(false);
    const [upgradeOpen, setUpgradeOpen] = useState(false);
    const [avatarEditHovered, setAvatarEditHovered] = useState(false);
    const [manageHovered, setManageHovered] = useState(false);
    const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
    const [cancelSuccess, setCancelSuccess] = useState(false);

    function resetPreferences() {
        setFullName(preferences.fullName);
        setUnit(preferences.unit);
        setResult(null);
    }

    async function handleSave() {
        setSaving(true);
        setResult(null);
        try {
            await onSave({ fullName: fullName.trim(), unit });
            setFullName(fullName.trim());
            setResult("saved");
        } catch {
            setResult("failed");
        } finally {
            setSaving(false);
        }
    }

    async function handleConfirmCancel() {
        const ok = await cancelSubscription();
        if (ok) {
            setCancelSuccess(true);
            setCancelConfirmOpen(false);
        }
    }

    if (planLoading || !plan) {
        return (
            <div style={{ padding: "28px 36px 60px", maxWidth: 720, marginInline: "auto", background: CLAY.canvas, fontFamily: CLAY.font }}>
                <div role="status" aria-label="Loading account" className="space-y-4"><div className="ra-skeleton h-7 w-1/3" /><div className="ra-skeleton h-32" /><div className="ra-skeleton h-24" /></div>
            </div>
        );
    }

    const planConfig = PLANS[plan.planId];
    const isPro = plan.planId === "pro";
    const periodEndLabel = plan.currentPeriodEnd
        ? new Date(plan.currentPeriodEnd).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })
        : "—";

    return (
        <div style={{ padding: "28px 36px 60px", maxWidth: 720, marginInline: "auto", background: CLAY.canvas, fontFamily: CLAY.font }}>
            <h1 style={{ margin: "0 0 6px", fontSize: 28, fontWeight: 400, letterSpacing: "-0.01em", color: CLAY.textPrimary }}>
                Account Settings
            </h1>
            <p style={{ margin: "0 0 28px", fontSize: 13.5, color: CLAY.textMuted }}>
                Manage your profile, application preferences, and subscription details.
            </p>

            <section style={{
                border: `1px solid ${CLAY.border}`, borderRadius: 16, background: CLAY.surface, padding: 24, marginBottom: 24,
                boxShadow: "none",
            }}>
                <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
                    <div style={{ position: "relative", flexShrink: 0 }}>
                        <div style={{
                            width: 64, height: 64, borderRadius: "50%", overflow: "hidden",
                            background: CLAY.surfaceChip,
                            border: `1px solid ${CLAY.border}`,
                            display: "flex", alignItems: "center", justifyContent: "center",
                        }}>
                            {avatarUrl ? (
                                <img src={avatarUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                            ) : (
                                <span style={{ fontSize: 20, fontWeight: 500, color: CLAY.textPlaceholder }}>
                                    {fullName ? fullName.charAt(0).toUpperCase() : "?"}
                                </span>
                            )}
                        </div>
                        <button
                            type="button"
                            aria-label="Change avatar"
                            onMouseEnter={() => setAvatarEditHovered(true)}
                            onMouseLeave={() => setAvatarEditHovered(false)}
                            style={{
                                position: "absolute", bottom: -2, right: -2, width: 24, height: 24, borderRadius: 12,
                                background: CLAY.accentText, border: `2px solid ${CLAY.surface}`, display: "flex",
                                alignItems: "center", justifyContent: "center", cursor: "pointer",
                                boxShadow: "none",
                                transition: "box-shadow 180ms ease",
                            }}
                        >
                            <EditIcon />
                        </button>
                    </div>

                    <div style={{ display: "flex", gap: 24, flex: 1, flexWrap: "wrap" }}>
                        <div style={{ flex: 1, minWidth: 180 }}>
                            <FieldLabel>Full name</FieldLabel>
                            <input
                                value={fullName}
                                aria-label="Full name"
                                maxLength={100}
                                disabled={saving}
                                onChange={(e) => { setFullName(e.target.value); setResult(null); }}
                                style={{
                                    width: "100%", height: 40, borderRadius: 12, border: `1px solid ${CLAY.border}`,
                                    padding: "0 14px", fontSize: 13.5, color: CLAY.textPrimary, outline: "none",
                                    fontFamily: CLAY.font, background: CLAY.surface,
                                    boxShadow: "none",
                                }}
                            />
                        </div>
                        <div style={{ flex: 1, minWidth: 180 }}>
                            <FieldLabel>Email address</FieldLabel>
                            <input
                                value={userEmail}
                                aria-label="Account email"
                                readOnly
                                style={{
                                    width: "100%", height: 40, borderRadius: 12, border: `1px solid ${CLAY.border}`,
                                    padding: "0 14px", fontSize: 13.5, color: CLAY.accentText, outline: "none",
                                    fontFamily: CLAY.font, background: CLAY.surface,
                                    boxShadow: "none",
                                }}
                            />
                        </div>
                    </div>
                </div>
            </section>

            <section style={{
                border: `1px solid ${CLAY.border}`, borderRadius: 16, background: CLAY.surface, overflow: "hidden", marginBottom: 24,
                boxShadow: "none",
            }}>
                <div style={{ padding: "16px 24px" }}>
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 500, color: CLAY.textPrimary }}>Preferences</h3>
                </div>

                <div style={{ padding: "6px 24px 8px" }}>
                    <PreferenceRow
                        title="Unit of Measure"
                        description="Used for project quantities, CSV exports and tracing. Drawing coordinates stay in metres."
                        control={
                            <SegmentedControl
                                value={unit}
                                onChange={value => { if (!saving) { setUnit(value); setResult(null); } }}
                                options={[
                                    { value: "metric", label: "Metric (m, cm)" },
                                    { value: "imperial", label: "Imperial (ft)" },
                                ]}
                            />
                        }
                        last
                    />
                </div>
            </section>

            <section style={{
                border: `1px solid ${CLAY.border}`, borderRadius: 16, background: CLAY.surface, overflow: "hidden", marginBottom: 24,
                boxShadow: "none",
            }}>
                <div style={{ padding: "16px 24px" }}>
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 500, color: CLAY.textPrimary }}>Account &amp; Subscription</h3>
                </div>

                <div style={{ padding: "12px 24px 24px", display: "flex", gap: 40, flexWrap: "wrap" }}>
                    <div style={{ flex: 1, minWidth: 200 }}>
                        <FieldLabel>Current tier</FieldLabel>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
                            <span style={{
                                background: CLAY.surfaceChip, color: CLAY.textPrimary, fontSize: 11, fontWeight: 500,
                                padding: "4px 11px", borderRadius: 999, letterSpacing: "0.03em",
                                border: `1px solid ${CLAY.border}`,
                            }}>
                                {paymentGateEnabled() ? planConfig.label.toUpperCase() : "FREE ACCESS"}
                            </span>
                            <span style={{ fontSize: 13, color: CLAY.accentText, fontWeight: 400 }}>
                                {!paymentGateEnabled() ? "All features included for free" : planConfig.priceMonthly === 0
                                    ? "Free plan"
                                    : `Billed monthly ($${planConfig.priceMonthly.toFixed(2)}/mo)`}
                            </span>
                        </div>

                        {paymentGateEnabled() && isPro && (
                            <>
                                <FieldLabel>{plan.cancelAtPeriodEnd ? "Access ends" : "Renews"}</FieldLabel>
                                <p style={{ margin: "0 0 6px", fontSize: 13.5, fontWeight: 500, color: CLAY.textPrimary }}>
                                    {periodEndLabel}
                                </p>
                                {plan.cancelAtPeriodEnd && (
                                    <p style={{ margin: "0 0 14px", fontSize: 12, color: CLAY.dangerText }}>
                                        Your subscription is set to cancel. You’ll keep Pro access until then.
                                    </p>
                                )}
                                {!plan.cancelAtPeriodEnd && <div style={{ marginBottom: 14 }} />}
                            </>
                        )}

                        {!paymentGateEnabled() ? null : !isPro ? (
                            <a
                                href="/pricing"
                                style={{
                                    fontSize: 13, fontWeight: 500, color: CLAY.accentText,
                                    display: "inline-flex", alignItems: "center", gap: 5, textDecoration: "none",
                                }}
                            >
                                Upgrade to Pro
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                                    <path d="M5 12h14M13 6l6 6-6 6" />
                                </svg>
                            </a>
                        ) : plan.cancelAtPeriodEnd ? (
                            <span style={{ fontSize: 12.5, color: CLAY.textMuted }}>
                                Changed your mind? <a href="/customer-portal" style={{ color: CLAY.accentText }}>Manage in customer portal</a>
                            </span>
                        ) : (
                            <button
                                type="button"
                                onClick={() => setCancelConfirmOpen(true)}
                                onMouseEnter={() => setManageHovered(true)}
                                onMouseLeave={() => setManageHovered(false)}
                                style={{
                                    fontSize: 13, fontWeight: 500, color: manageHovered ? CLAY.dangerText : CLAY.textMuted,
                                    display: "inline-flex", alignItems: "center", gap: 5, background: "none", border: "none",
                                    padding: 0, cursor: "pointer", fontFamily: CLAY.font, transition: "color 160ms ease",
                                }}
                            >
                                Cancel Subscription
                            </button>
                        )}

                        {cancelSuccess && (
                            <p style={{ margin: "10px 0 0", fontSize: 12, color: CLAY.successText }}>
                                Cancellation scheduled — you’ll stay on Pro until {periodEndLabel}.
                            </p>
                        )}
                        {cancelError && (
                            <p style={{ margin: "10px 0 0", fontSize: 12, color: CLAY.dangerText }}>
                                {cancelError}
                            </p>
                        )}
                    </div>

                    <div style={{ flex: 1, minWidth: 200 }}>
                        <FieldLabel>Projects</FieldLabel>
                        <p style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 500, color: CLAY.textPrimary }}>
                            {plan.projectsUsed} {plan.projectLimit != null ? `/ ${plan.projectLimit}` : "(unlimited)"}
                        </p>
                        {plan.projectLimit != null && (
                            <div style={{
                                height: 10, borderRadius: 999, overflow: "hidden", marginBottom: 18,
                                background: CLAY.surface,
                                border: `1px solid ${CLAY.border}`,
                            }}>
                                <div style={{
                                    width: `${Math.min(100, Math.round((plan.projectsUsed / plan.projectLimit) * 100))}%`,
                                    height: "100%",
                                    background: plan.projectsUsed >= plan.projectLimit ? CLAY.dangerText : CLAY.successText,
                                    borderRadius: 999,
                                }} />
                            </div>
                        )}

                        {paymentGateEnabled() && !isPro && (
                            <ClayButton onClick={() => setUpgradeOpen((o) => !o)} fullWidth>
                                <ArrowUpIcon />
                                Compare Plans
                            </ClayButton>
                        )}
                    </div>
                </div>

                {paymentGateEnabled() && upgradeOpen && (
                    <div style={{ boxShadow: "none", padding: "20px 24px 24px" }}>
                        <p style={{ margin: "0 0 14px", fontSize: 12.5, fontWeight: 500, letterSpacing: "0.04em", textTransform: "uppercase", color: CLAY.textPlaceholder }}>
                            Choose a plan
                        </p>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(160px, 100%), 1fr))", gap: 14 }}>
                            {PLAN_ORDER.map((id) => {
                                const p = PLANS[id];
                                const isCurrent = id === plan.planId;
                                return (
                                    <div
                                        key={id}
                                        style={{
                                            border: `1px solid ${CLAY.border}`, borderRadius: 18, padding: 16,
                                            background: isCurrent ? CLAY.accentSoft : CLAY.surface,
                                            boxShadow: "none",
                                        }}
                                    >
                                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                                            <span style={{ fontSize: 13.5, fontWeight: 500, color: CLAY.textPrimary }}>{p.label}</span>
                                            {isCurrent && (
                                                <span style={{ fontSize: 10, fontWeight: 500, color: CLAY.successText, letterSpacing: "0.03em" }}>CURRENT</span>
                                            )}
                                        </div>
                                        <p style={{ margin: "0 0 12px", fontSize: 18, fontWeight: 500, color: CLAY.textPrimary }}>
                                            {p.priceMonthly === 0 ? "$0" : `$${p.priceMonthly}`}
                                            <span style={{ fontSize: 11.5, fontWeight: 400, color: CLAY.textPlaceholder }}>/mo</span>
                                        </p>
                                        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 14 }}>
                                            {p.displayFeatures.filter(([, on]) => on).map(([f]) => (
                                                <div key={f} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                                    <CheckIcon />
                                                    <span style={{ fontSize: 12, color: CLAY.textMuted }}>{f}</span>
                                                </div>
                                            ))}
                                        </div>
                                        {isCurrent ? (
                                            <ClayButton disabled fullWidth>Current plan</ClayButton>
                                        ) : (
                                            <a href="/pricing" style={{ display: "block" }}>
                                                <ClayButton fullWidth variant="primary">Switch</ClayButton>
                                            </a>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
            </section>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 8, flexWrap: "wrap", gap: 12 }}>
                <button
                    type="button"
                    style={{
                        display: "flex", alignItems: "center", gap: 6, background: "none", border: "none",
                        color: CLAY.dangerText, fontSize: 13, fontWeight: 500, cursor: "pointer", padding: 0,
                        fontFamily: CLAY.font,
                    }}
                >
                    Deactivate Account
                </button>

                <div style={{ display: "flex", gap: 10 }}>
                    {result === "failed" && <span role="alert">Couldn’t save changes. Check your connection and try again.</span>}
                    {result === "saved" && <span role="status">Changes saved</span>}
                    <ClayButton onClick={resetPreferences} disabled={saving}>Cancel</ClayButton>
                    <ClayButton onClick={handleSave} disabled={saving || !fullName.trim() || fullName.trim().length > 100} variant="primary">
                        {saving ? "Saving…" : "Save Changes"}
                    </ClayButton>
                </div>
            </div>

            {cancelConfirmOpen && (
                <div style={{
                    position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)",
                    display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50,
                }}>
                    <div style={{
                        background: CLAY.canvas, borderRadius: 16, padding: 28, maxWidth: 380, width: "90%",
                        boxShadow: "none", fontFamily: CLAY.font,
                    }}>
                        <h3 style={{ margin: "0 0 10px", fontSize: 17, fontWeight: 500, color: CLAY.textPrimary }}>
                            Cancel your subscription?
                        </h3>
                        <p style={{ margin: "0 0 22px", fontSize: 13, lineHeight: 1.6, color: CLAY.textMuted }}>
                            You’ll keep full Pro access until {periodEndLabel}. After that, your account moves to
                            the Free plan and any projects beyond the Free limit become read-only until you
                            resubscribe or remove them.
                        </p>
                        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                            <ClayButton onClick={() => setCancelConfirmOpen(false)} disabled={canceling}>
                                Keep Pro
                            </ClayButton>
                            <ClayButton onClick={handleConfirmCancel} disabled={canceling} variant="danger">
                                {canceling ? "Cancelling…" : "Cancel Subscription"}
                            </ClayButton>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

function PreferenceRow({
    title, description, control, last,
}: {
    title: string;
    description: string;
    control: React.ReactNode;
    last?: boolean;
}) {
    return (
        <div style={{
            display: "flex", alignItems: "center", justifyContent: "space-between", gap: 20,
            padding: "18px 0",
            boxShadow: "none",
        }}>
            <div style={{ maxWidth: 380 }}>
                <p style={{ margin: "0 0 3px", fontSize: 13.5, fontWeight: 500, color: CLAY.textPrimary }}>{title}</p>
                <p style={{ margin: 0, fontSize: 12.5, color: CLAY.textMuted }}>{description}</p>
            </div>
            <div style={{ flexShrink: 0 }}>{control}</div>
        </div>
    );
}
