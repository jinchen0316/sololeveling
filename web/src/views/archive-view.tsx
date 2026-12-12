import { useState } from "react"
import { KnowledgeMap } from "@/components/knowledge-map"
import { Sheet, SheetContent } from "@/components/ui/sheet"
import { ConceptPanel, HardknowView } from "@/views/hardknow-view"
import { BooksView } from "@/views/books-view"

/** 書庫: the university-level knowledge map, the user's bookshelf with AI picks, and the research feed (前沿動態). */
export function ArchiveView({ tab, vaultName, busy }: { tab: "map" | "shelf" | "feed"; vaultName: string; busy: boolean }) {
  const [trail, setTrail] = useState<{ name: string; context: string }[]>([])
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1">
        {tab === "map" ? (
          <div className="h-full overflow-y-auto">
            <div className="mx-auto max-w-[1400px] px-4 py-4 sm:px-6">
              <KnowledgeMap onExplain={(name, context) => setTrail([{ name, context }])} />
            </div>
          </div>
        ) : tab === "shelf" ? (
          <BooksView busy={busy} />
        ) : (
          <HardknowView vaultName={vaultName} busy={busy} />
        )}
      </div>
      <Sheet open={trail.length > 0} onOpenChange={(o) => !o && setTrail([])}>
        <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-[520px]">
          <ConceptPanel trail={trail} setTrail={setTrail} vaultName={vaultName} onChanged={() => window.dispatchEvent(new Event("focus"))} />
        </SheetContent>
      </Sheet>
    </div>
  )
}
