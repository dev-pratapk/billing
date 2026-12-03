"use client";

import { useConfirm } from "@/components/confirm";
import { useState, useTransition } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addCategory, deleteCategory, renameCategory } from "../actions";

type Category = { id: string; name: string };

export function CategoryManager({ categories }: { categories: Category[] }) {
  const confirm = useConfirm();
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<{ ok: boolean; error?: string }>, success: string, after?: () => void) {
    startTransition(async () => {
      const res = await action();
      if (res.ok) {
        toast.success(success);
        after?.();
      } else {
        toast.error(res.error ?? "Something went wrong");
      }
    });
  }

  return (
    <div className="space-y-4">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => addCategory(newName), `Added "${newName.trim()}"`, () => setNewName(""));
        }}
      >
        <Input
          aria-label="New category name"
          placeholder="New category, e.g. Kids Wear"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          className="h-12 text-base"
          maxLength={40}
        />
        <Button type="submit" disabled={pending || newName.trim() === ""} className="h-12 px-4">
          <Plus className="size-5" />
          <span className="sr-only sm:not-sr-only sm:ml-1">Add</span>
        </Button>
      </form>

      <ul className="divide-y rounded-xl border">
        {categories.map((c) => (
          <li key={c.id} className="flex items-center gap-2 p-3">
            {editing?.id === c.id ? (
              <form
                className="flex flex-1 gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(() => renameCategory(c.id, editing.name), "Category renamed", () => setEditing(null));
                }}
              >
                <Input
                  aria-label={`New name for ${c.name}`}
                  value={editing.name}
                  onChange={(e) => setEditing({ id: c.id, name: e.target.value })}
                  className="h-11 text-base"
                  maxLength={40}
                  autoFocus
                />
                <Button type="submit" disabled={pending} className="h-11">Save</Button>
                <Button type="button" variant="ghost" className="h-11" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
              </form>
            ) : (
              <>
                <span className="flex-1 text-base font-medium">{c.name}</span>
                <Button
                  variant="ghost"
                  size="icon-lg"
                  aria-label={`Rename ${c.name}`}
                  disabled={pending}
                  onClick={() => setEditing({ id: c.id, name: c.name })}
                >
                  <Pencil className="size-5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-lg"
                  aria-label={`Delete ${c.name}`}
                  disabled={pending}
                  onClick={async () => {
                    if (!(await confirm({ title: `Delete the category "${c.name}"?`, description: "Products in it are kept, with no category.", confirmLabel: "Delete", destructive: true }))) return;
                    run(() => deleteCategory(c.id), `Deleted "${c.name}"`);
                  }}
                >
                  <Trash2 className="size-5 text-destructive" />
                </Button>
              </>
            )}
          </li>
        ))}
        {categories.length === 0 && (
          <li className="p-4 text-muted-foreground">No categories yet. Add one above.</li>
        )}
      </ul>
    </div>
  );
}
