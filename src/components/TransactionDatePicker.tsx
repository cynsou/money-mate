import { useState } from "react";
import { format, parseISO } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { displayDate } from "@/lib/dates";

export function TransactionDatePicker({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs font-medium text-muted-foreground">{label}</p>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" className="w-full justify-start bg-card" aria-label={`${label}: ${displayDate(value)}`}><CalendarIcon />{displayDate(value)}</Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar mode="single" selected={parseISO(value)} defaultMonth={parseISO(value)} captionLayout="dropdown" startMonth={new Date(2000, 0)} endMonth={new Date(2100, 11)} onSelect={(date) => {
            if (date) { onChange(format(date, "yyyy-MM-dd")); setOpen(false); }
          }} className="pointer-events-auto p-3" />
        </PopoverContent>
      </Popover>
    </div>
  );
}