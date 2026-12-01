'use client'

/**
 * The error boundary of signed-in pages. It sits inside the `(signed-in)` layout, so the shell and navigation stay
 * when a page fails and only the content shows the error. The root `app/error.tsx` still catches what fails above it
 * (the shell's own session read).
 */
export { default } from '../error'
