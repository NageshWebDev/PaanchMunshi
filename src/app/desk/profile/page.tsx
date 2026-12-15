"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { PageHeader } from "@/components/desk-shell";
import { UpgradeAlert } from "@/components/upgrade-alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChoiceSelect } from "@/components/choice-select";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, apiGet, apiPut } from "@/lib/browser";
import { emptyProfile, type ClientProfile, type ProfileData } from "@/lib/schemas";

type Experience = ProfileData["experience"][number];
type Project = ProfileData["projects"][number];
type Education = ProfileData["education"][number];
type Certificate = ProfileData["certificates"][number];

export default function ProfilePage() {
  const [profile, setProfile] = useState<ClientProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [parsing, setParsing] = useState(false);

  useEffect(() => {
    let active = true;
    apiGet<{ profile: ClientProfile }>("/api/profile", { timeoutMs: 8_000 })
      .then((data) => {
        if (active) setProfile(data.profile);
      })
      .catch((reason: Error) => {
        console.error("Hunt profile load failed", reason);
        if (active) setError(reason.message);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!profile) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          back
          title="Hunt profile"
          description="This is the only source the bots are allowed to use. Review a parsed resume before you save it."
        />
        {error ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm">Hunt profile could not be loaded.</p>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setError(null);
                apiGet<{ profile: ClientProfile }>("/api/profile", { timeoutMs: 8_000 })
                  .then((data) => setProfile(data.profile))
                  .catch((reason: Error) => {
                    console.error("Hunt profile load failed", reason);
                    setError(reason.message);
                  });
              }}
            >
              Try again
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        )}
      </div>
    );
  }

  const personal = profile.personal;
  const screening = profile.screening;

  function updatePersonal(patch: Partial<ProfileData["personal"]>) {
    setProfile((current) =>
      current ? { ...current, personal: { ...current.personal, ...patch } } : current,
    );
  }

  function updateScreening(patch: Partial<ProfileData["screening"]>) {
    setProfile((current) =>
      current ? { ...current, screening: { ...current.screening, ...patch } } : current,
    );
  }

  async function save() {
    if (!profile) return;
    setSaving(true);
    setError(null);
    try {
      const data = await apiPut<{ profile: ClientProfile }>("/api/profile", {
        profile,
        resumeFileId: profile.resumeFileId ?? undefined,
      });
      setProfile(data.profile);
      toast.success("Hunt profile saved");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Could not save.";
      setError(message);
      if (!(reason instanceof ApiError && reason.upgrade)) toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  async function parseResume(file: File) {
    setParsing(true);
    setError(null);
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/profile/parse", { method: "POST", body });
      const data = (await response.json()) as {
        error?: string;
        upgrade?: boolean;
        profile?: ProfileData;
        fileId?: string;
      };
      if (!response.ok || !data.profile || !data.fileId) {
        throw new ApiError(data.error || "Could not read that PDF.", Boolean(data.upgrade));
      }
      setProfile({ ...emptyProfile(), ...data.profile, resumeFileId: data.fileId });
      toast.success("Parsed. Review every field, then save.");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Could not parse.";
      setError(message);
    } finally {
      setParsing(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back
        title="Hunt profile"
        description="This is the only source the bots are allowed to use. Review a parsed resume before you save it."
      />
      <Button variant="outline" className="w-fit" nativeButton={false} render={<Link href="/desk/job-sites" />}>
        Edit job sites
      </Button>
      <UpgradeAlert message={error} />
      <Card>
        <CardHeader>
          <CardTitle>Resume PDF</CardTitle>
          <CardDescription>
            Upload a PDF. The parser fills this form and stores the file encrypted. Nothing is saved until you click Save.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Input
            type="file"
            accept="application/pdf"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void parseResume(file);
            }}
          />
          {parsing ? <Spinner /> : null}
        </CardContent>
      </Card>
      <Tabs defaultValue="personal">
        <TabsList>
          <TabsTrigger value="personal">Personal</TabsTrigger>
          <TabsTrigger value="experience">Experience</TabsTrigger>
          <TabsTrigger value="skills">Skills</TabsTrigger>
          <TabsTrigger value="projects">Projects</TabsTrigger>
          <TabsTrigger value="education">Education</TabsTrigger>
          <TabsTrigger value="certificates">Certificates</TabsTrigger>
          <TabsTrigger value="screening">Screening</TabsTrigger>
        </TabsList>
        <TabsContent value="personal">
          <FieldGroup>
            {(
              [
                ["fullName", "Full name"],
                ["email", "Email"],
                ["phone", "Phone"],
                ["location", "Location"],
                ["headline", "Headline"],
                ["linkedin", "LinkedIn"],
                ["portfolio", "Portfolio"],
                ["github", "GitHub"],
              ] as const
            ).map(([key, label]) => (
              <Field key={key}>
                <FieldLabel htmlFor={key}>{label}</FieldLabel>
                <Input
                  id={key}
                  value={personal[key]}
                  onChange={(event) => updatePersonal({ [key]: event.target.value })}
                />
              </Field>
            ))}
            <Field>
              <FieldLabel htmlFor="summary">Summary</FieldLabel>
              <Textarea
                id="summary"
                value={personal.summary}
                onChange={(event) => updatePersonal({ summary: event.target.value })}
              />
            </Field>
          </FieldGroup>
        </TabsContent>
        <TabsContent value="experience" className="flex flex-col gap-4">
          {profile.experience.map((job, index) => (
            <ExperienceCard
              key={index}
              job={job}
              onChange={(next) =>
                setProfile((current) =>
                  current
                    ? {
                        ...current,
                        experience: current.experience.map((item, itemIndex) =>
                          itemIndex === index ? next : item,
                        ),
                      }
                    : current,
                )
              }
              onRemove={() =>
                setProfile((current) =>
                  current
                    ? { ...current, experience: current.experience.filter((_, i) => i !== index) }
                    : current,
                )
              }
            />
          ))}
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setProfile((current) =>
                current
                  ? {
                      ...current,
                      experience: [
                        ...current.experience,
                        {
                          company: "",
                          title: "",
                          location: "",
                          start: "",
                          end: "",
                          current: false,
                          bullets: [],
                        },
                      ],
                    }
                  : current,
              )
            }
          >
            Add role
          </Button>
        </TabsContent>
        <TabsContent value="skills">
          <Field>
            <FieldLabel htmlFor="skills">One skill per line</FieldLabel>
            <Textarea
              id="skills"
              value={profile.skills.join("\n")}
              onChange={(event) =>
                setProfile((current) =>
                  current
                    ? {
                        ...current,
                        skills: event.target.value
                          .split("\n")
                          .map((line) => line.trim())
                          .filter(Boolean),
                      }
                    : current,
                )
              }
            />
          </Field>
        </TabsContent>
        <TabsContent value="projects" className="flex flex-col gap-4">
          {profile.projects.map((project, index) => (
            <ProjectCard
              key={index}
              project={project}
              onChange={(next) =>
                setProfile((current) =>
                  current
                    ? {
                        ...current,
                        projects: current.projects.map((item, itemIndex) =>
                          itemIndex === index ? next : item,
                        ),
                      }
                    : current,
                )
              }
              onRemove={() =>
                setProfile((current) =>
                  current
                    ? { ...current, projects: current.projects.filter((_, i) => i !== index) }
                    : current,
                )
              }
            />
          ))}
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setProfile((current) =>
                current
                  ? {
                      ...current,
                      projects: [
                        ...current.projects,
                        { name: "", stack: [], description: "", links: [] },
                      ],
                    }
                  : current,
              )
            }
          >
            Add project
          </Button>
        </TabsContent>
        <TabsContent value="education" className="flex flex-col gap-4">
          {profile.education.map((school, index) => (
            <EducationCard
              key={index}
              school={school}
              onChange={(next) =>
                setProfile((current) =>
                  current
                    ? {
                        ...current,
                        education: current.education.map((item, itemIndex) =>
                          itemIndex === index ? next : item,
                        ),
                      }
                    : current,
                )
              }
            />
          ))}
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setProfile((current) =>
                current
                  ? {
                      ...current,
                      education: [
                        ...current.education,
                        { school: "", degree: "", field: "", start: "", end: "" },
                      ],
                    }
                  : current,
              )
            }
          >
            Add education
          </Button>
        </TabsContent>
        <TabsContent value="certificates" className="flex flex-col gap-4">
          {profile.certificates.map((certificate, index) => (
            <CertificateCard
              key={index}
              certificate={certificate}
              onChange={(next) =>
                setProfile((current) =>
                  current
                    ? {
                        ...current,
                        certificates: current.certificates.map((item, itemIndex) =>
                          itemIndex === index ? next : item,
                        ),
                      }
                    : current,
                )
              }
            />
          ))}
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setProfile((current) =>
                current
                  ? {
                      ...current,
                      certificates: [
                        ...current.certificates,
                        { name: "", issuer: "", date: "", fileId: "" },
                      ],
                    }
                  : current,
              )
            }
          >
            Add certificate
          </Button>
        </TabsContent>
        <TabsContent value="screening">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="currentCtc">Current CTC</FieldLabel>
              <Input
                id="currentCtc"
                value={screening.currentCtc}
                onChange={(event) => updateScreening({ currentCtc: event.target.value })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="expectedCtc">Expected CTC</FieldLabel>
              <Input
                id="expectedCtc"
                value={screening.expectedCtc}
                onChange={(event) => updateScreening({ expectedCtc: event.target.value })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="notice">Notice period</FieldLabel>
              <Input
                id="notice"
                value={screening.noticePeriod}
                onChange={(event) => updateScreening({ noticePeriod: event.target.value })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="years">Years of experience</FieldLabel>
              <Input
                id="years"
                value={screening.yearsOfExperience}
                onChange={(event) => updateScreening({ yearsOfExperience: event.target.value })}
              />
            </Field>
            <Field>
              <FieldLabel>Work mode</FieldLabel>
              <ChoiceSelect
                value={screening.workMode}
                onValueChange={(value) =>
                  updateScreening({ workMode: value as ProfileData["screening"]["workMode"] })
                }
                options={[
                  { value: "any", label: "Any" },
                  { value: "remote", label: "Remote" },
                  { value: "hybrid", label: "Hybrid" },
                  { value: "onsite", label: "Onsite" },
                ]}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="locations">Preferred locations, one per line</FieldLabel>
              <Textarea
                id="locations"
                value={screening.locations.join("\n")}
                onChange={(event) =>
                  updateScreening({
                    locations: event.target.value
                      .split("\n")
                      .map((line) => line.trim())
                      .filter(Boolean),
                  })
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="answers">Saved answers, one per line as Question | Answer</FieldLabel>
              <Textarea
                id="answers"
                value={screening.otherAnswers
                  .map((item) => `${item.question} | ${item.answer}`)
                  .join("\n")}
                onChange={(event) =>
                  updateScreening({
                    otherAnswers: event.target.value
                      .split("\n")
                      .map((line) => {
                        const [question, ...rest] = line.split("|");
                        return {
                          question: question?.trim() ?? "",
                          answer: rest.join("|").trim(),
                        };
                      })
                      .filter((item) => item.question),
                  })
                }
              />
            </Field>
          </FieldGroup>
        </TabsContent>
      </Tabs>
      <Button type="button" onClick={() => void save()} disabled={saving}>
        {saving ? <Spinner data-icon="inline-start" /> : null}
        Save profile
      </Button>
    </div>
  );
}

function ExperienceCard({
  job,
  onChange,
  onRemove,
}: {
  job: Experience;
  onChange: (job: Experience) => void;
  onRemove: () => void;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 pt-6">
        <FieldGroup>
          <Field>
            <FieldLabel>Company</FieldLabel>
            <Input value={job.company} onChange={(event) => onChange({ ...job, company: event.target.value })} />
          </Field>
          <Field>
            <FieldLabel>Title</FieldLabel>
            <Input value={job.title} onChange={(event) => onChange({ ...job, title: event.target.value })} />
          </Field>
          <Field>
            <FieldLabel>Location</FieldLabel>
            <Input value={job.location} onChange={(event) => onChange({ ...job, location: event.target.value })} />
          </Field>
          <Field>
            <FieldLabel>Start</FieldLabel>
            <Input value={job.start} onChange={(event) => onChange({ ...job, start: event.target.value })} />
          </Field>
          <Field>
            <FieldLabel>End</FieldLabel>
            <Input value={job.end} onChange={(event) => onChange({ ...job, end: event.target.value })} />
          </Field>
          <Field>
            <FieldLabel>Bullets, one per line</FieldLabel>
            <Textarea
              value={job.bullets.join("\n")}
              onChange={(event) =>
                onChange({
                  ...job,
                  bullets: event.target.value
                    .split("\n")
                    .map((line) => line.trim())
                    .filter(Boolean),
                })
              }
            />
          </Field>
        </FieldGroup>
        <Button type="button" variant="outline" onClick={onRemove}>
          Remove role
        </Button>
      </CardContent>
    </Card>
  );
}

function ProjectCard({
  project,
  onChange,
  onRemove,
}: {
  project: Project;
  onChange: (project: Project) => void;
  onRemove: () => void;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 pt-6">
        <Field>
          <FieldLabel>Name</FieldLabel>
          <Input value={project.name} onChange={(event) => onChange({ ...project, name: event.target.value })} />
        </Field>
        <Field>
          <FieldLabel>Stack, comma separated</FieldLabel>
          <Input
            value={project.stack.join(", ")}
            onChange={(event) =>
              onChange({
                ...project,
                stack: event.target.value
                  .split(",")
                  .map((item) => item.trim())
                  .filter(Boolean),
              })
            }
          />
        </Field>
        <Field>
          <FieldLabel>Description</FieldLabel>
          <Textarea
            value={project.description}
            onChange={(event) => onChange({ ...project, description: event.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel>Links, one per line as Label | URL</FieldLabel>
          <Textarea
            value={project.links.map((link) => `${link.label} | ${link.url}`).join("\n")}
            onChange={(event) =>
              onChange({
                ...project,
                links: event.target.value
                  .split("\n")
                  .map((line) => {
                    const [label, ...rest] = line.split("|");
                    return { label: label?.trim() ?? "", url: rest.join("|").trim() };
                  })
                  .filter((link) => link.url || link.label),
              })
            }
          />
        </Field>
        <Button type="button" variant="outline" onClick={onRemove}>
          Remove project
        </Button>
      </CardContent>
    </Card>
  );
}

function EducationCard({
  school,
  onChange,
}: {
  school: Education;
  onChange: (school: Education) => void;
}) {
  return (
    <Card>
      <CardContent className="grid gap-3 pt-6 md:grid-cols-2">
        {(
          [
            ["school", "School"],
            ["degree", "Degree"],
            ["field", "Field"],
            ["start", "Start"],
            ["end", "End"],
          ] as const
        ).map(([key, label]) => (
          <Field key={key}>
            <FieldLabel>{label}</FieldLabel>
            <Input value={school[key]} onChange={(event) => onChange({ ...school, [key]: event.target.value })} />
          </Field>
        ))}
      </CardContent>
    </Card>
  );
}

function CertificateCard({
  certificate,
  onChange,
}: {
  certificate: Certificate;
  onChange: (certificate: Certificate) => void;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 pt-6">
        <Field>
          <FieldLabel>Name</FieldLabel>
          <Input value={certificate.name} onChange={(event) => onChange({ ...certificate, name: event.target.value })} />
        </Field>
        <Field>
          <FieldLabel>Issuer</FieldLabel>
          <Input
            value={certificate.issuer}
            onChange={(event) => onChange({ ...certificate, issuer: event.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel>Date</FieldLabel>
          <Input value={certificate.date} onChange={(event) => onChange({ ...certificate, date: event.target.value })} />
        </Field>
        <Field>
          <FieldLabel>File</FieldLabel>
          <Input
            type="file"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              const body = new FormData();
              body.set("file", file);
              body.set("kind", "certificate");
              const response = await fetch("/api/files", { method: "POST", body });
              const data = (await response.json()) as { id?: string; error?: string };
              if (!response.ok || !data.id) {
                toast.error(data.error || "Upload failed");
                return;
              }
              onChange({ ...certificate, fileId: data.id });
              toast.success("Certificate file stored");
            }}
          />
          {certificate.fileId ? (
            <a className="text-sm underline" href={`/api/files/${certificate.fileId}`}>
              Download stored file
            </a>
          ) : null}
        </Field>
      </CardContent>
    </Card>
  );
}
