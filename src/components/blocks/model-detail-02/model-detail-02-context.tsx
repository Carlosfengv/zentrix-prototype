"use client";
import { createContext, useContext, type ComponentPropsWithoutRef, type ReactNode } from "react";
export type ProviderIconRenderer = (name: string, size: number) => ReactNode;
type DetailText = (value: string, parameters?: Readonly<Record<string, string | number>>) => string;
export function createModelDetailText(labels?: Readonly<Record<string, string>>): DetailText {
    return (value, parameters) => {
        let result = labels?.[value] ?? value;
        if (parameters)
            for (const [key, replacement] of Object.entries(parameters))
                result = result.replaceAll(`{${key}}`, String(replacement));
        return result;
    };
}
export const ModelDetailScope = createContext<{
    prefix: string;
    renderProviderIcon?: ProviderIconRenderer;
    locale: string;
    text: DetailText;
}>({ prefix: "", locale: "en-US", text: createModelDetailText() });
export const useModelDetailText = () => useContext(ModelDetailScope).text;
export const useModelDetailLocale = () => useContext(ModelDetailScope).locale;
export const scopedId = (prefix: string, id: string) => prefix ? `${prefix}-${id}` : id;
export function ModelSection({ id, "aria-labelledby": labelledBy, ...props }: ComponentPropsWithoutRef<"section"> & {
    "data-model-section"?: boolean | string;
}) {
    const { prefix } = useContext(ModelDetailScope);
    return <section {...props} id={id ? scopedId(prefix, id) : undefined} aria-labelledby={labelledBy ? scopedId(prefix, labelledBy) : undefined} data-model-section={props["data-model-section"] === true ? id : props["data-model-section"]}/>;
}
export function ModelHeading({ as: Tag = "h1", id, ...props }: ComponentPropsWithoutRef<"h1"> & {
    as?: "h1" | "h3";
}) {
    const { prefix } = useContext(ModelDetailScope);
    return <Tag {...props} id={id ? scopedId(prefix, id) : undefined}/>;
}
