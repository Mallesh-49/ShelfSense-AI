package com.smartpantry.service;

import com.smartpantry.dto.ConsumptionDtos.*;
import com.smartpantry.entity.ConsumptionRecord;
import com.smartpantry.entity.PantryItem;
import com.smartpantry.entity.RecordType;
import com.smartpantry.entity.User;
import com.smartpantry.mapper.PantryMapper;
import com.smartpantry.repository.ConsumptionRecordRepository;
import com.smartpantry.repository.PantryItemRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;

@Service
public class ConsumptionService {

    private final ConsumptionRecordRepository recordRepository;
    private final PantryItemRepository pantryRepository;
    private final PantryMapper mapper;

    public ConsumptionService(
            ConsumptionRecordRepository recordRepository,
            PantryItemRepository pantryRepository,
            PantryMapper mapper) {
        this.recordRepository = recordRepository;
        this.pantryRepository = pantryRepository;
        this.mapper = mapper;
    }

    @Transactional
    public ConsumptionResponse record(User user, ConsumptionRequest req) {
        BigDecimal computedValue = req.estimatedValueInr() != null ? req.estimatedValueInr() : BigDecimal.ZERO;
        PantryItem linkedItem = null;

        if (req.pantryItemId() != null) {
            linkedItem = pantryRepository.findByIdAndUserId(req.pantryItemId(), user.getId()).orElse(null);
            if (linkedItem != null && req.deductFromPantry()) {
                BigDecimal currentQty = linkedItem.getQuantity();
                if (computedValue.compareTo(BigDecimal.ZERO) == 0 && currentQty.compareTo(BigDecimal.ZERO) > 0) {
                    computedValue = linkedItem.getPurchasePriceInr()
                            .multiply(req.quantity().min(currentQty))
                            .divide(currentQty, 2, RoundingMode.HALF_UP);
                }
                BigDecimal remaining = currentQty.subtract(req.quantity());
                if (remaining.compareTo(new BigDecimal("0.01")) <= 0) {
                    pantryRepository.delete(linkedItem);
                    linkedItem = null;
                } else {
                    linkedItem.setQuantity(remaining);
                    linkedItem.setPurchasePriceInr(linkedItem.getPurchasePriceInr().subtract(computedValue).max(BigDecimal.ZERO));
                    pantryRepository.save(linkedItem);
                }
            }
        }

        ConsumptionRecord rec = new ConsumptionRecord();
        rec.setUser(user);
        rec.setPantryItem(linkedItem);
        rec.setItemName(req.itemName().trim());
        rec.setCategory(req.category().trim());
        rec.setRecordType(req.recordType());
        rec.setQuantity(req.quantity());
        rec.setUnit(req.unit().trim());
        rec.setWeightKgEquivalent(mapper.toKgEquivalent(req.quantity(), req.unit()));
        rec.setEstimatedValueInr(computedValue);
        rec.setReason(req.recordType() == RecordType.WASTED ? req.reason() : null);
        rec.setRecordDate(req.recordDate());
        rec.setNotes(req.notes());
        return toDto(recordRepository.save(rec));
    }

    public List<ConsumptionResponse> list(User user, String type) {
        List<ConsumptionRecord> rows = (type != null && (type.equalsIgnoreCase("consumed") || type.equalsIgnoreCase("wasted")))
                ? recordRepository.findByUserIdAndRecordTypeOrderByRecordDateDesc(user.getId(), RecordType.valueOf(type.toUpperCase()))
                : recordRepository.findByUserIdOrderByRecordDateDescIdDesc(user.getId());
        return rows.stream().map(this::toDto).toList();
    }

    public ConsumptionSummaryResponse summary(User user) {
        List<ConsumptionRecord> rows = recordRepository.findByUserIdOrderByRecordDateDescIdDesc(user.getId());
        BigDecimal consumedKg = BigDecimal.ZERO;
        BigDecimal wastedKg = BigDecimal.ZERO;
        BigDecimal savedInr = BigDecimal.ZERO;
        BigDecimal wastedInr = BigDecimal.ZERO;

        for (ConsumptionRecord r : rows) {
            if (r.getRecordType() == RecordType.CONSUMED) {
                consumedKg = consumedKg.add(r.getWeightKgEquivalent());
                savedInr = savedInr.add(r.getEstimatedValueInr());
            } else {
                wastedKg = wastedKg.add(r.getWeightKgEquivalent());
                wastedInr = wastedInr.add(r.getEstimatedValueInr());
            }
        }
        BigDecimal totalKg = consumedKg.add(wastedKg);
        BigDecimal pct = totalKg.compareTo(BigDecimal.ZERO) > 0
                ? consumedKg.multiply(BigDecimal.valueOf(100)).divide(totalKg, 1, RoundingMode.HALF_UP)
                : BigDecimal.valueOf(100);

        return new ConsumptionSummaryResponse(totalKg, consumedKg, wastedKg, savedInr, wastedInr, pct);
    }

    private ConsumptionResponse toDto(ConsumptionRecord r) {
        return new ConsumptionResponse(
                r.getId(),
                r.getPantryItem() != null ? r.getPantryItem().getId() : null,
                r.getItemName(), r.getCategory(), r.getRecordType().name().toLowerCase(),
                r.getQuantity(), r.getUnit(), r.getWeightKgEquivalent(),
                r.getEstimatedValueInr(), r.getReason(), r.getRecordDate(), r.getNotes()
        );
    }
}
