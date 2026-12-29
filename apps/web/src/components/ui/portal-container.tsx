"use client"

import * as React from "react"

/**
 * Where menus and dialogs are put on the page. They normally go at the end of
 * `<body>`, but while an element is in full screen the browser draws only that
 * element, so a view with a full screen mode has to offer itself as the place.
 */
const PortalContainerContext = React.createContext<HTMLElement | null>(null)

export const PortalContainerProvider = PortalContainerContext.Provider

/** Undefined means the default, the end of `<body>`. */
export const usePortalContainer = () =>
  React.useContext(PortalContainerContext) ?? undefined
