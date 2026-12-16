package ru.ivt.subscriptiontracker.app.template;

import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import ru.ivt.subscriptiontracker.app.category.repository.CategoryRepository;
import ru.ivt.subscriptiontracker.app.subscription.repository.SubscriptionRepository;

import java.io.IOException;

import static org.springframework.http.HttpStatus.*;
import static ru.ivt.subscriptiontracker.app.template.Template.Status.*;

@Service
@RequiredArgsConstructor
@Transactional
public class TemplateService {
    private final TemplateRepository templates;
    private final CategoryRepository categories;
    private final SubscriptionRepository subscriptions;

    public Template requirePublished(Long id) {
        return templates.findByIdAndStatus(id, PUBLISHED).orElseThrow(() ->
                new ResponseStatusException(CONFLICT, "Шаблон недоступен. Создайте подписку вручную"));
    }

    @Transactional(readOnly = true)
    public Page<TemplateResponse> list(String name, Long categoryId, Template.Status status, Pageable pageable) {
        Template filter = new Template();
        filter.setName(name == null ? null : name.strip());
        filter.setStatus(status);
        filter.setCategoryId(categoryId);
        ExampleMatcher matcher = ExampleMatcher.matching()
                .withMatcher("name", m -> m.contains().ignoreCase());
        return templates.findAll(Example.of(filter, matcher), pageable)
                .map(t -> TemplateResponse.from(t, false));
    }

    @Transactional(readOnly = true)
    public Template get(Long id) {
        return templates.findById(id).orElseThrow(TemplateService::missing);
    }

    private static ResponseStatusException missing() {
        return new ResponseStatusException(NOT_FOUND, "Шаблон не найден");
    }

    private Template lock(Long id) {
        return templates.findLockedById(id).orElseThrow(TemplateService::missing);
    }

    public TemplateResponse save(Long id, TemplateRequest request) {
        Template t = id == null ? new Template() : lock(id);
        if (request.amount() != null && request.currency() == null) {
            throw new IllegalArgumentException("Для стоимости укажите валюту RUB");
        }
        if (request.categoryId() != null && !categories.existsById(request.categoryId())) {
            throw new IllegalArgumentException("Категория не найдена");
        }
        String previousName = t.getName();
        t.setName(request.name().strip());
        t.setDescription(request.description());
        t.setCategoryId(request.categoryId());
        t.setPeriod(request.period());
        t.setAmount(request.amount());
        t.setCurrency(request.currency());
        validatePublication(t);
        templates.saveAndFlush(t);
        if (id != null && !t.getName().equals(previousName)) {
            subscriptions.renameInherited(id, t.getName());
        }
        return TemplateResponse.from(t, templates.existsByNameIgnoreCaseAndIdNot(t.getName(), t.getId()));
    }

    private void validatePublication(Template t) {
        if (t.getStatus() == PUBLISHED && (t.getCategoryId() == null || t.getPeriod() == null)) {
            throw new IllegalArgumentException("Для публикации укажите категорию и период оплаты");
        }
    }

    public TemplateResponse changeStatus(Long id, Template.Status status) {
        Template t = lock(id);
        if (status == DRAFT || (status == ARCHIVED && t.getStatus() != PUBLISHED)) {
            throw new ResponseStatusException(CONFLICT, "Недопустимый переход статуса");
        }
        t.setStatus(status);
        validatePublication(t);
        return TemplateResponse.from(templates.saveAndFlush(t), false);
    }

    public void delete(Long id) {
        Template t = lock(id);
        if (t.getStatus() != DRAFT) {
            throw new ResponseStatusException(CONFLICT, "Удалить можно только черновик");
        }
        templates.delete(t);
    }

    public TemplateResponse upload(Long id, MultipartFile file) throws IOException {
        String type = TemplateIcon.validate(file);
        lock(id);
        templates.replaceIcon(id, file.getBytes(), type);
        return TemplateResponse.from(get(id), false);
    }

    @Transactional(readOnly = true)
    public byte[] readIcon(Long id) {
        return templates.readIcon(id);
    }
}
