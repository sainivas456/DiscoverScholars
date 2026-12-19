import React, { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { CANONICAL_DOMAINS, type UserProfile } from "@/types/api";

interface EditProfileDialogProps {
  profile: UserProfile;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isSaving: boolean;
  onSave: (payload: {
    name: string;
    title?: string;
    institution?: string;
    stations: string[];
    focus_tags: string[];
  }) => Promise<void>;
}

export const EditProfileDialog: React.FC<EditProfileDialogProps> = ({
  profile,
  open,
  onOpenChange,
  isSaving,
  onSave,
}) => {
  const [name, setName] = useState(profile.name);
  const [title, setTitle] = useState(profile.title ?? "");
  const [institution, setInstitution] = useState(profile.institution ?? "");
  const [stations, setStations] = useState<string[]>(profile.stations);
  const [tagsText, setTagsText] = useState(profile.focus_tags.join(", "));

  useEffect(() => {
    if (open) {
      setName(profile.name);
      setTitle(profile.title ?? "");
      setInstitution(profile.institution ?? "");
      setStations(profile.stations);
      setTagsText(profile.focus_tags.join(", "));
    }
  }, [open, profile]);

  const toggleStation = (domain: string) => {
    setStations((prev) =>
      prev.includes(domain) ? prev.filter((d) => d !== domain) : [...prev, domain]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const focusTags = tagsText
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    await onSave({
      name: name.trim(),
      title: title.trim() || undefined,
      institution: institution.trim() || undefined,
      stations: stations.length > 0 ? stations : profile.stations,
      focus_tags: focusTags,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[540px] max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Research Profile</DialogTitle>
          <DialogDescription>
            Update your identity, Dashboard Research Stations, and Focus Tags. Changes immediately
            re-rank your stations and recommendations.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="profile-name">Name</Label>
            <Input
              id="profile-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              minLength={2}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="profile-title">Role / Title</Label>
              <Input
                id="profile-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., PhD Student, Professor"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="profile-institution">Institution</Label>
              <Input
                id="profile-institution"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="e.g., MIT, Stanford"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Research Stations (Dashboard Feeds)</Label>
            <div className="grid grid-cols-2 gap-2 rounded-lg border p-3 bg-muted/20">
              {CANONICAL_DOMAINS.map((domain) => (
                <label
                  key={domain}
                  className="flex items-center space-x-2 text-sm cursor-pointer"
                >
                  <Checkbox
                    checked={stations.includes(domain)}
                    onCheckedChange={() => toggleStation(domain)}
                  />
                  <span>{domain}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="profile-tags">Focus Tags (comma-separated)</Label>
            <Textarea
              id="profile-tags"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="e.g., Transformers, Graph Neural Networks, Quantum Error Correction"
              rows={3}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
