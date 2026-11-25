"use client";
import { PersonalSettings, type PersonalSettingsProps, type PersonalSettingsView } from "../personal-settings-01";
export type ResourceSettingsProps = Omit<PersonalSettingsProps, "defaultView" | "enabledViews" | "lockedNavigation">;
const workspaceViews: readonly PersonalSettingsView[] = [
    "models",
    "keys",
    "credentials",
    "profile",
    "preferences",
    "usage",
    "modelUsage",
    "callLogs",
];
/** Starts on model services and exposes the full settings navigation in a host workspace. */
export function ResourceSettings(props: ResourceSettingsProps) {
    return <PersonalSettings defaultView="models" enabledViews={props.embedded ? workspaceViews : undefined} lockedNavigation {...props}/>;
}
