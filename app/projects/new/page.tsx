import Link from "next/link";
import { NewProjectForm } from "./new-project-form";

export default function NewProjectPage() {
  return (
    <main>
      <Link href="/">All projects</Link>
      <h1>New project</h1>
      <p className="notice" role="note">
        Only scan APIs you own or have permission to test.
      </p>
      <NewProjectForm />
    </main>
  );
}
