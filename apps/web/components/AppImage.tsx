import Image, { type ImageProps } from "next/image";

export type AppImageProps = Omit<ImageProps, "alt"> & {
  /** Required: every static image must have a text alternative. */
  alt: string;
};

/**
 * Shared wrapper around `next/image` for the static export.
 *
 * The site exports to plain files with no image server, so `unoptimized` is
 * explicit and the app supplies pre-sized static files. `next/image` still
 * handles the markup contract: responsive `sizes`, intrinsic dimensions to
 * avoid layout shift, lazy loading below the fold and async decoding.
 */
export function AppImage({
  alt,
  loading = "lazy",
  decoding = "async",
  unoptimized = true,
  ...props
}: AppImageProps) {
  return (
    <Image alt={alt} loading={loading} decoding={decoding} unoptimized={unoptimized} {...props} />
  );
}
