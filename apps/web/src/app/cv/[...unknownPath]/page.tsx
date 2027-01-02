import { notFound } from 'next/navigation';

/** Deeper unknown paths under `/cv` answer inside the CV layout, so they carry its robots meta tag too (public-site PS-5). */
export default function UnknownCvPathPage(): never {
  notFound();
}
