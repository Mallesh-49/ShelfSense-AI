package com.smartpantry.repository;

import com.smartpantry.entity.ConsumptionRecord;
import com.smartpantry.entity.RecordType;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface ConsumptionRecordRepository extends JpaRepository<ConsumptionRecord, Long> {
    List<ConsumptionRecord> findByUserIdOrderByRecordDateDescIdDesc(Long userId);
    List<ConsumptionRecord> findByUserIdAndRecordTypeOrderByRecordDateDesc(Long userId, RecordType recordType);
}
