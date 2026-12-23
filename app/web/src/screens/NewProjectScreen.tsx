import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "react-aria-components";
import { api, unwrap } from "../api/client";
import { Field } from "../components/Form";
import { OakBand } from "../components/OakBand";
import { inProject, navigate } from "../lib/route";
import { t } from "../wording";

export function NewProjectScreen() {
  const [name, setName] = useState("");
  const create = useMutation({
    mutationFn: async () => unwrap(await api.POST("/api/projects", { body: { name } })),
    onSuccess: (p) => inProject(p.id, { kind: "setup" }),
  });
  const s = t.newProject;
  const ready = name.trim() !== "";

  return (
    <>
      <OakBand page={{ kind: "new" }} />
      <div className="narrow">
        <h1 className="visually-hidden">{s.title}</h1>
        <form
          className="panel form-panel np-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) create.mutate();
          }}
        >
          <Field label={s.name} value={name} onChange={setName} width="long" autoFocus />
          <p className="row-meta">{s.nameHint}</p>
          <div className="form-actions">
            <Button type="submit" className="button button-primary" isDisabled={!ready || create.isPending}>
              {s.create}
            </Button>
            <Button className="button" onPress={() => navigate({ name: "home" })}>
              {s.cancel}
            </Button>
          </div>
          {create.error && (
            <p className="error" role="alert">
              {create.error.message}
            </p>
          )}
        </form>
      </div>
    </>
  );
}
